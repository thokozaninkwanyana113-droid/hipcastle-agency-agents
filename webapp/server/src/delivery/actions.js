// Phase 3: approved actions. The agents' work leaves the building only after BOTH a person on the
// team reviewed and sent it AND the client approved it:
//   • social posts  — the client approves the content milestone → staff schedule → published to the
//                     client's Facebook Page at the planned times (cancellable until then)
//   • ad changes    — the client approves each change → applied in their Meta ad account, only
//                     within the monthly ad cap agreed with them
//   • website       — the client approves the prototype → staff deploy it live on Netlify
import { db, row, rows } from '../db.js';
import { logEvent } from '../events.js';
import { linksOf } from '../integrations/reports.js';
import { adAccountCurrency, listCampaigns, metaAdsWriteConfigured, metaPagesConfigured, publishPagePost, updateCampaign } from '../integrations/meta.js';
import { netlifyConfigured, createNetlifySite, deployNetlifyZip } from '../integrations/netlify.js';
import { zipFiles } from './preview.js';

const fail = (msg, status = 409) => { throw Object.assign(new Error(msg), { status }); };
const DAYS_PER_MONTH = 30.4;
const sastToUtc = (s) => { // 'YYYY-MM-DD HH:MM' in SAST (UTC+2) → UTC SQL datetime
  const m = String(s || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:00+02:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString().replace('T', ' ').slice(0, 19);
};

// ---------------------------------------------------------------- proposals from agents (tools)
export function saveSocialPosts(orderId, draftId, posts) {
  if (!Array.isArray(posts) || !posts.length) return { error: 'Send at least one post' };
  const clean = [];
  for (const [i, p] of posts.slice(0, 30).entries()) {
    const text = String(p?.text || '').trim();
    const at = sastToUtc(p?.publish_at);
    if (text.length < 10 || text.length > 5000) return { error: `Post ${i + 1}: text must be 10–5000 characters` };
    if (!at) return { error: `Post ${i + 1}: publish_at must be "YYYY-MM-DD HH:MM" (SAST)` };
    if (p.link && !/^https:\/\/\S+$/.test(p.link)) return { error: `Post ${i + 1}: link must start with https://` };
    clean.push({ text, link: p.link || null, at });
  }
  db.prepare("DELETE FROM social_posts WHERE draft_id = ? AND status = 'proposed'").run(draftId);
  const ins = db.prepare('INSERT INTO social_posts (order_id, draft_id, text, link, publish_at) VALUES (?, ?, ?, ?, ?)');
  for (const c of clean) ins.run(orderId, draftId, c.text, c.link, c.at);
  return { saved: clean.length, note: 'Saved for review. Nothing is published until the client approves and the team schedules them.' };
}

export async function campaignsFor(orderId) {
  const l = linksOf(orderId);
  if (!l.meta_ad_account) return { error: 'No Meta ad account is linked to this engagement' };
  return { currency: await adAccountCurrency(l.meta_ad_account), monthly_cap_rand: l.ad_monthly_cap_rand ?? null, campaigns: await listCampaigns(l.meta_ad_account) };
}

export async function proposeAdChange(orderId, draftId, input) {
  const l = linksOf(orderId);
  if (!l.meta_ad_account) return { error: 'No Meta ad account is linked to this engagement' };
  const action = input?.action;
  if (!['pause', 'resume', 'set_daily_budget'].includes(action)) return { error: 'action must be pause, resume or set_daily_budget' };
  const reason = String(input?.reason || '').trim();
  if (reason.length < 10) return { error: 'Give the client a clear reason (at least 10 characters)' };
  const camp = (await listCampaigns(l.meta_ad_account)).find((c) => c.id === String(input?.campaign_id));
  if (!camp) return { error: 'Unknown campaign — use list_campaigns' };
  let budget = null;
  if (action === 'set_daily_budget') {
    budget = Math.round(Number(input?.daily_budget_rand));
    if (!(budget >= 20 && budget <= 50_000)) return { error: 'daily_budget_rand must be between R20 and R50 000' };
    if (camp.daily_budget_rand == null) return { error: 'This campaign has no campaign-level daily budget (budgets are set on its ad sets) — propose pause/resume instead' };
  }
  const r = db.prepare(`INSERT INTO ad_changes (order_id, draft_id, campaign_id, campaign_name, action, daily_budget_rand, previous_daily_budget_rand, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .get(orderId, draftId, camp.id, camp.name, action, budget, camp.daily_budget_rand ?? null, reason.slice(0, 600));
  return { proposed: r.id, note: 'Proposed for the client to approve. Nothing changes in the ad account until they do.' };
}

/** A new draft for the same milestone replaces the previous draft's unapproved proposals. */
export function cancelStaleProposals(milestoneId, keepDraftId) {
  const ids = rows(db.prepare('SELECT id FROM deliverable_drafts WHERE milestone_id = ? AND id <> ?').all(milestoneId, keepDraftId)).map((d) => d.id);
  for (const id of ids) {
    db.prepare("UPDATE social_posts SET status = 'cancelled' WHERE draft_id = ? AND status = 'proposed'").run(id);
    db.prepare("UPDATE ad_changes SET status = 'cancelled' WHERE draft_id = ? AND status = 'proposed'").run(id);
  }
}

// ---------------------------------------------------------------- client approval of the milestone
/** Hook: the client approved a milestone → posts in its sent draft become approved (ready to schedule). */
export function onMilestoneApproved(milestoneId) {
  const d = row(db.prepare("SELECT id FROM deliverable_drafts WHERE milestone_id = ? AND status = 'sent' ORDER BY id DESC LIMIT 1").get(milestoneId));
  if (!d) return 0;
  return db.prepare("UPDATE social_posts SET status = 'approved', approved_at = datetime('now') WHERE draft_id = ? AND status = 'proposed'").run(d.id).changes;
}

// ---------------------------------------------------------------- social publishing
export function scheduleApprovedPosts(orderId, actorId) {
  if (!metaPagesConfigured()) fail('Add META_ACCESS_TOKEN (with Page publishing access) to publish posts', 400);
  if (!linksOf(orderId).fb_page_id) fail('Link the client’s Facebook Page on the engagement first');
  const n = db.prepare("UPDATE social_posts SET status = 'scheduled' WHERE order_id = ? AND status = 'approved'").run(orderId).changes;
  if (!n) fail('There are no approved posts to schedule');
  logEvent('actions.posts_scheduled', `${n} approved post(s) scheduled for order #${orderId}`, { actor: actorId });
  return n;
}
export function cancelPost(orderId, postId, actorId) {
  const n = db.prepare("UPDATE social_posts SET status = 'cancelled' WHERE id = ? AND order_id = ? AND status IN ('proposed','approved','scheduled')").run(postId, orderId).changes;
  if (!n) fail('Only posts that haven’t been published can be cancelled');
  logEvent('actions.post_cancelled', `Post #${postId} cancelled`, { actor: actorId });
}
/** Job: publish scheduled posts that are due. */
export async function publishDuePosts() {
  const due = rows(db.prepare("SELECT p.*, l.fb_page_id FROM social_posts p LEFT JOIN engagement_links l ON l.order_id = p.order_id WHERE p.status = 'scheduled' AND p.publish_at <= datetime('now') ORDER BY p.publish_at LIMIT 20").all());
  let ok = 0, bad = 0;
  for (const p of due) {
    try {
      if (!p.fb_page_id) throw new Error('No Facebook Page linked');
      const id = await publishPagePost(p.fb_page_id, { message: p.text, link: p.link });
      db.prepare("UPDATE social_posts SET status = 'published', external_id = ?, published_at = datetime('now'), error = NULL WHERE id = ?").run(id, p.id);
      ok++;
    } catch (err) {
      db.prepare("UPDATE social_posts SET status = 'failed', error = ? WHERE id = ?").run(String(err.message).slice(0, 300), p.id);
      logEvent('actions.post_failed', `Post #${p.id} for order #${p.order_id} failed: ${err.message}`.slice(0, 300), { level: 'warn' });
      bad++;
    }
  }
  return due.length ? `${ok} post(s) published${bad ? `, ${bad} failed` : ''}` : 'Nothing due';
}

// ---------------------------------------------------------------- ad changes (client approves each)
export async function decideAdChange(orderId, changeId, approve, user) {
  const c = row(db.prepare("SELECT * FROM ad_changes WHERE id = ? AND order_id = ?").get(changeId, orderId));
  if (!c) fail('Change not found', 404);
  if (c.status !== 'proposed') fail(`This change is already ${c.status}`);
  const d = row(db.prepare('SELECT status FROM deliverable_drafts WHERE id = ?').get(c.draft_id));
  if (d?.status !== 'sent') fail('This change hasn’t been sent to you yet');
  if (!approve) {
    db.prepare("UPDATE ad_changes SET status = 'rejected', decided_by = ?, decided_at = datetime('now') WHERE id = ?").run(user.id, c.id);
    logEvent('actions.ad_change_rejected', `Client declined ad change #${c.id} (${c.action} “${c.campaign_name}”)`, { actor: user.id });
    return row(db.prepare('SELECT * FROM ad_changes WHERE id = ?').get(c.id));
  }
  if (!metaAdsWriteConfigured()) fail('Ad changes can’t be applied yet — the agency hasn’t connected ad management. Your approval is saved; the team will apply it.', 503);
  const l = linksOf(orderId);
  const currency = await adAccountCurrency(l.meta_ad_account);
  const camps = await listCampaigns(l.meta_ad_account);
  const camp = camps.find((x) => x.id === c.campaign_id);
  if (!camp) fail('That campaign no longer exists in the ad account');
  // Guardrail: anything that can increase spend must keep active daily budgets within the agreed monthly cap.
  if (c.action !== 'pause') {
    if (currency !== 'ZAR') fail(`The ad account bills in ${currency}; budget changes are only automated for ZAR accounts`);
    if (!l.ad_monthly_cap_rand) fail('No monthly ad cap is agreed for this engagement yet — the team must set one before spend can increase');
    const daily = camps.filter((x) => x.id !== camp.id && x.status === 'ACTIVE').reduce((s, x) => s + (x.daily_budget_rand || 0), 0)
      + (c.action === 'set_daily_budget' ? c.daily_budget_rand : (camp.daily_budget_rand || 0));
    if (daily * DAYS_PER_MONTH > l.ad_monthly_cap_rand) fail(`This would take daily budgets to R${daily} (≈ R${Math.round(daily * DAYS_PER_MONTH)} a month), above the agreed cap of R${l.ad_monthly_cap_rand}`);
  }
  try {
    if (c.action === 'pause') await updateCampaign(c.campaign_id, { status: 'PAUSED' });
    else if (c.action === 'resume') await updateCampaign(c.campaign_id, { status: 'ACTIVE' });
    else await updateCampaign(c.campaign_id, { daily_budget: String(c.daily_budget_rand * 100) });
    db.prepare("UPDATE ad_changes SET status = 'applied', decided_by = ?, decided_at = datetime('now'), error = NULL WHERE id = ?").run(user.id, c.id);
    logEvent('actions.ad_change_applied', `Client approved and applied: ${c.action} “${c.campaign_name}”${c.daily_budget_rand ? ` → R${c.daily_budget_rand}/day` : ''}`, { actor: user.id, level: 'warn' });
  } catch (err) {
    db.prepare("UPDATE ad_changes SET status = 'failed', decided_by = ?, decided_at = datetime('now'), error = ? WHERE id = ?").run(user.id, String(err.message).slice(0, 300), c.id);
    logEvent('actions.ad_change_failed', `Ad change #${c.id} failed: ${err.message}`.slice(0, 300), { level: 'error' });
  }
  return row(db.prepare('SELECT * FROM ad_changes WHERE id = ?').get(c.id));
}

// ---------------------------------------------------------------- website go-live
export async function deploySite(draftId, actor) {
  const d = row(db.prepare('SELECT d.*, m.status AS milestone_status FROM deliverable_drafts d JOIN milestones m ON m.id = d.milestone_id WHERE d.id = ?').get(draftId));
  if (!d || d.kind !== 'site') fail('Website prototype not found', 404);
  if (d.status !== 'sent' || d.milestone_status !== 'done') fail('The client must approve this prototype before it can go live');
  if (!netlifyConfigured()) fail('Add NETLIFY_TOKEN to deploy websites', 400);
  const files = rows(db.prepare('SELECT path, content FROM draft_files WHERE draft_id = ? ORDER BY path').all(d.id));
  if (files.some((f) => /\[(VERIFY|CLIENT INPUT)\b/i.test(f.content))) fail('Resolve every placeholder in the pages before going live');
  const l = linksOf(d.order_id);
  const o = row(db.prepare('SELECT reference FROM orders WHERE id = ?').get(d.order_id));
  try {
    let siteId = l.netlify_site_id;
    if (!siteId) {
      siteId = (await createNetlifySite(`hipcastle-${o.reference.toLowerCase()}`)).id;
      db.prepare(`INSERT INTO engagement_links (order_id, netlify_site_id) VALUES (?, ?) ON CONFLICT(order_id) DO UPDATE SET netlify_site_id = excluded.netlify_site_id`).run(d.order_id, siteId);
    }
    const dep = await deployNetlifyZip(siteId, zipFiles(files));
    const rec = row(db.prepare("INSERT INTO site_deploys (order_id, draft_id, site_id, deploy_id, url, status, created_by) VALUES (?, ?, ?, ?, ?, 'live', ?) RETURNING *")
      .get(d.order_id, d.id, siteId, dep.id, dep.url, actor.id));
    logEvent('actions.site_deployed', `${o.reference}: website deployed live at ${dep.url} by ${actor.name}`, { actor: actor.id, ref: o.reference, level: 'warn' });
    return rec;
  } catch (err) {
    db.prepare("INSERT INTO site_deploys (order_id, draft_id, status, error, created_by) VALUES (?, ?, 'failed', ?, ?)").run(d.order_id, d.id, String(err.message).slice(0, 300), actor.id);
    throw Object.assign(err, { status: err.status || 502 });
  }
}

export function actionsFor(orderId, { staff }) {
  return {
    posts: rows(db.prepare("SELECT id, draft_id, platform, text, link, publish_at, status, external_id, error, published_at FROM social_posts WHERE order_id = ? AND status <> 'cancelled' ORDER BY publish_at").all(orderId))
      .filter((p) => staff || db.prepare("SELECT 1 FROM deliverable_drafts WHERE id = ? AND status = 'sent'").get(p.draft_id)),
    ad_changes: rows(db.prepare("SELECT * FROM ad_changes WHERE order_id = ? AND status <> 'cancelled' ORDER BY id DESC").all(orderId))
      .filter((c) => staff || db.prepare("SELECT 1 FROM deliverable_drafts WHERE id = ? AND status = 'sent'").get(c.draft_id)),
    deploys: rows(db.prepare('SELECT id, draft_id, url, status, error, created_at FROM site_deploys WHERE order_id = ? ORDER BY id DESC LIMIT 10').all(orderId)),
    ...(staff && { ready: { facebook: metaPagesConfigured(), ads: metaAdsWriteConfigured(), netlify: netlifyConfigured() } }),
  };
}
