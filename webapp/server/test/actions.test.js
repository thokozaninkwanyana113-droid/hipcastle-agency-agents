// Phase 3 approved actions: social publishing, ad changes within a cap, website go-live — each only
// after staff review AND client approval. Simulated Claude, Facebook, Meta Ads and Netlify.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SITE_URL = 'https://hipcastle.test';
process.env.META_ACCESS_TOKEN = 'meta-system-user';
process.env.NETLIFY_POLL_MS = '1';
const { createApp } = await import('../src/app.js');
const { seed } = await import('../src/seed.js');
const { db } = await import('../src/db.js');
const D = await import('../src/delivery/drafts.js');
const A = await import('../src/delivery/actions.js');
const { setIntegrationFetch } = await import('../src/integrations/http.js');

let server, base, admin, client;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const replies = [];
D.setDraftClient({ messages: { stream: () => { const r = replies.shift(); return { finalMessage: async () => r }; } } });
const turn = (content, stop = 'tool_use') => ({ stop_reason: stop, usage: { input_tokens: 1000, output_tokens: 500 }, content });
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const doc = (t) => turn([{ type: 'text', text: `# ${t}\n\n## Summary\n${'This plan is specific to the client and their market in Pretoria East. '.repeat(5)}` }], 'end_turn');

// Simulated external APIs
const graph = { posts: [], campaigns: { 111111: { name: 'Pretoria guarding', status: 'ACTIVE', daily_budget: '20000' }, 222222: { name: 'Retargeting', status: 'ACTIVE', daily_budget: '10000' } }, writes: [], mangle: false };
const netlify = { sites: [], deploys: [] };
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
setIntegrationFetch(async (url, opts = {}) => {
  const u = new URL(String(url)); const body = opts.body && typeof opts.body === 'string' ? JSON.parse(opts.body) : null;
  if (u.host === 'graph.facebook.com') {
    const parts = u.pathname.split('/').filter(Boolean).slice(1);
    if (parts[0] === '55555' && u.searchParams.get('fields') === 'access_token') return json({ access_token: 'page-token', id: '55555' });
    if (parts[0] === '55555' && parts[1] === 'feed') { if (body.message.includes('FAIL')) return json({ error: { message: 'Page publishing not permitted' } }, 403); graph.posts.push({ ...body, auth: opts.headers.Authorization }); return json({ id: `55555_${graph.posts.length}` }); }
    if (parts[0] === 'act_123456789' && parts[1] === 'campaigns') return json({ data: Object.entries(graph.campaigns).map(([id, c]) => ({ id, ...c })) });
    if (parts[0] === 'act_123456789') return json({ currency: 'ZAR' });
    const c = graph.campaigns[parts[0]];
    if (c && opts.method === 'POST') { graph.writes.push({ id: parts[0], ...body }); Object.assign(c, body.daily_budget && graph.mangle ? { daily_budget: String(Number(body.daily_budget) / 100) } : body); return json({ success: true }); }
    if (c) return json({ id: parts[0], daily_budget: c.daily_budget });
  }
  if (u.host === 'api.netlify.com') {
    if (u.pathname === '/api/v1/sites' && opts.method === 'POST') { const s = { id: `site-${netlify.sites.length + 1}`, name: body.name, ssl_url: `https://${body.name}.netlify.app` }; netlify.sites.push(s); return json(s, 201); }
    const m = u.pathname.match(/^\/api\/v1\/sites\/([^/]+)\/deploys$/);
    if (m) { const zip = Buffer.from(await new Response(opts.body).arrayBuffer()); netlify.deploys.push({ site: m[1], zip, ct: opts.headers['Content-Type'] }); return json({ id: `dep-${netlify.deploys.length}`, state: 'processing' }); }
    const g = u.pathname.match(/^\/api\/v1\/deploys\/(.+)$/);
    if (g) { const site = netlify.sites.find((s) => netlify.deploys.at(-1).site === s.id); return json({ id: g[1], state: 'ready', ssl_url: site.ssl_url }); }
  }
  return json({ error: { message: `unexpected ${url}` } }, 404);
});

async function order(slug, tier) {
  const t = (await call('GET', `/services/${slug}`)).data.tiers.find((x) => x.tier === tier);
  const o = (await call('POST', '/orders', { token: client, body: { tier_id: t.id, brief: `Security company in Pretoria East — ${slug}.` } })).data;
  db.prepare("UPDATE orders SET status = 'active' WHERE id = ?").run(o.id);
  return o;
}
const ms = (oid, key) => db.prepare('SELECT * FROM milestones WHERE order_id = ? AND key = ?').get(oid, key);
const draft = async (oid, mid) => { const r = await call('POST', `/drafts/orders/${oid}/milestones/${mid}/generate`, { token: admin, body: {} }); await new Promise((x) => setTimeout(x, 20)); await D.settleDrafts(); return r.data.id; };
const sendDraft = (id) => call('POST', `/drafts/${id}/send`, { token: admin, body: { reviewed: true } });
const sast = (offsetMin) => new Date(Date.now() + offsetMin * 60e3 + 2 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

before(async () => {
  seed({ demo: false, log: () => {} });
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  admin = (await call('POST', '/auth/login', { body: { email: 'admin@hipcastle.agency', password: 'ChangeMe123!' } })).data.token;
  client = (await call('POST', '/auth/register', { body: { name: 'Sipho Ndlovu', email: 'sipho@example.com', password: 'password123', company: 'Ndlovu Security' } })).data.token;
});
after(() => { setIntegrationFetch(null); server.close(); });

test('social posts: saved by the agent → client approves → staff schedules → published when due', async () => {
  const o = await order('marketing', 'essential');
  const m = ms(o.id, 'content_c1');
  replies.push(
    turn([use('p0', 'save_social_posts', { posts: [{ text: 'Bad date post here', publish_at: 'next Tuesday' }] })]),
    turn([use('p1', 'save_social_posts', { posts: [
      { text: 'Armed response in Pretoria East in minutes — WhatsApp us for a quote.', publish_at: sast(-10), link: 'https://ndlovu.example' },
      { text: 'Meet the team behind our 24/7 control room. FAIL', publish_at: sast(-5) },
      { text: 'Festive season security tips for your home this December.', publish_at: sast(60 * 24) },
    ] })]),
    doc('December content batch — Ndlovu Security'));
  const id = await draft(o.id, m.id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM social_posts WHERE draft_id = ?').get(id).n, 3);
  assert.equal((await call('GET', `/actions/orders/${o.id}`, { token: client })).data.posts.length, 0, 'clients see posts only once the draft is sent');
  assert.equal((await call('POST', `/actions/orders/${o.id}/posts/schedule`, { token: admin })).status, 409, 'nothing approved yet');
  assert.equal((await sendDraft(id)).status, 200);
  assert.equal((await call('GET', `/actions/orders/${o.id}`, { token: client })).data.posts.length, 3);
  await call('POST', `/orders/${o.id}/milestones/${m.id}/approve`, { token: client });
  await new Promise((x) => setTimeout(x, 30));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM social_posts WHERE draft_id = ? AND status = 'approved'").get(id).n, 3, 'client approval approves the posts');
  assert.match((await call('POST', `/actions/orders/${o.id}/posts/schedule`, { token: admin })).data.error, /Facebook Page/);
  await call('PUT', `/engagements/${o.id}/links`, { token: admin, body: { fb_page_id: '55555' } });
  assert.equal((await call('POST', `/actions/orders/${o.id}/posts/schedule`, { token: client })).status, 403);
  assert.equal((await call('POST', `/actions/orders/${o.id}/posts/schedule`, { token: admin })).data.scheduled, 3);
  const res = await A.publishDuePosts();
  assert.match(res, /1 post\(s\) published, 1 failed/);
  assert.equal(graph.posts.length, 1);
  assert.equal(graph.posts[0].auth, 'Bearer page-token', 'published with the Page token');
  assert.equal(graph.posts[0].link, 'https://ndlovu.example');
  const later = db.prepare("SELECT id, status FROM social_posts WHERE text LIKE 'Festive%'").get();
  assert.equal(later.status, 'scheduled', 'future posts wait for their time');
  await call('POST', `/actions/orders/${o.id}/posts/${later.id}/cancel`, { token: admin });
  assert.equal(db.prepare('SELECT status FROM social_posts WHERE id = ?').get(later.id).status, 'cancelled');
  assert.match(db.prepare("SELECT error FROM social_posts WHERE text LIKE 'Meet the team%'").get().error, /not permitted/);
});

test('ad changes: proposed by the agent, approved by the client only, within the cap, read back', async () => {
  const o = await order('paid-media', 'essential');
  await call('PUT', `/engagements/${o.id}/links`, { token: admin, body: { meta_ad_account: 'act_123456789' } });
  const m = db.prepare("SELECT * FROM milestones WHERE order_id = ? AND deliverable IS NOT NULL AND stage <> 'onboarding' AND key NOT IN ('tracking','build') ORDER BY position").get(o.id);
  replies.push(
    turn([use('l1', 'list_campaigns', {})]),
    turn([use('a1', 'propose_ad_change', { campaign_id: '222222', action: 'pause', reason: 'Retargeting has spent R3 000 with no leads in 30 days.' }),
      use('a2', 'propose_ad_change', { campaign_id: '111111', action: 'set_daily_budget', daily_budget_rand: 400, reason: 'Guarding campaign delivers leads at R180 each; scale up.' }),
      use('a3', 'propose_ad_change', { campaign_id: '999999', action: 'pause', reason: 'Unknown campaign test entry.' })]),
    doc('Ad account audit — Ndlovu Security'));
  const id = await draft(o.id, m.id);
  const changes = db.prepare('SELECT * FROM ad_changes WHERE draft_id = ? ORDER BY id').all(id);
  assert.equal(changes.length, 2, 'unknown campaign refused');
  assert.equal(changes[1].previous_daily_budget_rand, 200, 'Meta minor units read as rand (ZAR offset 100)');
  const [pause, scale] = changes;
  assert.equal((await call('POST', `/actions/orders/${o.id}/ad-changes/${pause.id}/decide`, { token: client, body: { approve: true } })).status, 409, 'not sent yet');
  await sendDraft(id);
  assert.equal((await call('POST', `/actions/orders/${o.id}/ad-changes/${pause.id}/decide`, { token: admin, body: { approve: true } })).status, 403, 'staff cannot approve the client’s spend');
  const off = await call('POST', `/actions/orders/${o.id}/ad-changes/${pause.id}/decide`, { token: client, body: { approve: true } });
  assert.equal(off.status, 503, 'ad changes are off until META_ADS_WRITE=on');
  process.env.META_ADS_WRITE = 'on';
  assert.equal((await call('POST', `/actions/orders/${o.id}/ad-changes/${pause.id}/decide`, { token: client, body: { approve: true } })).status, 200);
  assert.equal(graph.campaigns[222222].status, 'PAUSED');
  // Budget increase needs an agreed cap, and must fit it.
  assert.match((await call('POST', `/actions/orders/${o.id}/ad-changes/${scale.id}/decide`, { token: client, body: { approve: true } })).data.error, /No monthly ad cap/);
  await call('PUT', `/engagements/${o.id}/links`, { token: admin, body: { ad_monthly_cap_rand: 10000 } });
  assert.match((await call('POST', `/actions/orders/${o.id}/ad-changes/${scale.id}/decide`, { token: client, body: { approve: true } })).data.error, /above the agreed cap of R10000/);
  assert.equal(graph.campaigns[111111].daily_budget, '20000', 'nothing changed');
  await call('PUT', `/engagements/${o.id}/links`, { token: admin, body: { ad_monthly_cap_rand: 15000 } });
  const ok = await call('POST', `/actions/orders/${o.id}/ad-changes/${scale.id}/decide`, { token: client, body: { approve: true } });
  assert.equal(ok.data.ad_changes.find((c) => c.id === scale.id).status, 'applied');
  assert.equal(graph.campaigns[111111].daily_budget, '40000');
  // A mismatched read-back is reverted and reported.
  replies.push(turn([use('a4', 'propose_ad_change', { campaign_id: '111111', action: 'set_daily_budget', daily_budget_rand: 450, reason: 'Further scale after a strong week.' })]), doc('Ad audit v2'));
  const id2 = await draft(o.id, m.id);
  assert.equal(db.prepare("SELECT status FROM ad_changes WHERE id = ?").get(scale.id).status, 'applied', 'applied changes are kept on redraft');
  await sendDraft(id2);
  graph.mangle = true;
  const c4 = db.prepare('SELECT id FROM ad_changes WHERE draft_id = ?').get(id2);
  const r4 = await call('POST', `/actions/orders/${o.id}/ad-changes/${c4.id}/decide`, { token: client, body: { approve: true } });
  graph.mangle = false;
  const f = r4.data.ad_changes.find((c) => c.id === c4.id);
  assert.equal(f.status, 'failed');
  assert.match(f.error, /previous budget was restored/);
  assert.equal(graph.writes.at(-1).daily_budget, '40000', 'reverted to the previous budget');
  delete process.env.META_ADS_WRITE;
});

test('website go-live: only an approved prototype, deployed to Netlify, re-deploys reuse the site', async () => {
  const o = await order('engineering', 'essential');
  const m = ms(o.id, 'design');
  replies.push(turn([use('w', 'write_file', { path: 'index.html', content: '<h1>Ndlovu Security</h1>' })]), turn([{ type: 'text', text: '# Prototype\n\nHome page.' }], 'end_turn'));
  const id = await draft(o.id, m.id);
  await sendDraft(id);
  assert.match((await call('POST', `/actions/drafts/${id}/deploy`, { token: admin })).data.error, /client must approve/);
  await call('POST', `/orders/${o.id}/milestones/${m.id}/approve`, { token: client });
  assert.match((await call('POST', `/actions/drafts/${id}/deploy`, { token: admin })).data.error, /NETLIFY_TOKEN/);
  process.env.NETLIFY_TOKEN = 'nf-test';
  assert.equal((await call('POST', `/actions/drafts/${id}/deploy`, { token: client })).status, 403);
  const dep = await call('POST', `/actions/drafts/${id}/deploy`, { token: admin });
  assert.equal(dep.status, 201, JSON.stringify(dep.data));
  assert.match(dep.data.url, /^https:\/\/hipcastle-hc-[a-f0-9]+-[a-z0-9]+\.netlify\.app$/);
  assert.equal(netlify.deploys[0].ct, 'application/zip');
  assert.equal(netlify.deploys[0].zip.slice(0, 2).toString(), 'PK');
  await call('POST', `/actions/drafts/${id}/deploy`, { token: admin });
  assert.equal(netlify.sites.length, 1, 'the same Netlify site is reused');
  assert.equal(netlify.deploys.length, 2);
  const view = (await call('GET', `/actions/orders/${o.id}`, { token: client })).data;
  assert.equal(view.deploys[0].status, 'live');
  delete process.env.NETLIFY_TOKEN;
});
