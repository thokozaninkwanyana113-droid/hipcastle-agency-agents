// Tools the delivery agents can use while drafting (phase 2).
//   audit_website   — technical SEO, accessibility basics and speed of a public website
//   refresh_report  — fresh numbers from the client's connected accounts
//   write_file      — website prototypes: one static HTML/CSS file at a time
import { assertPublicUrl } from '../integrations/monitor.js';
import { rawFetch } from '../integrations/http.js';
import { pageSpeed } from '../integrations/google.js';
import { linksOf, PROVIDERS, refreshReport } from '../integrations/reports.js';
import { db, row } from '../db.js';
import { campaignsFor, proposeAdChange, saveSocialPosts } from './actions.js';

// ---------------------------------------------------------------- audit_website
async function fetchPublic(url, hops = 0) {
  await assertPublicUrl(url);
  const t = Date.now();
  const res = await rawFetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'HipcastleAudit/1.0 (+site audit for a client)' } });
  if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.get('location') && hops < 4) {
    return { ...(await fetchPublic(new URL(res.headers.get('location'), url).toString(), hops + 1)), redirected_from: url };
  }
  const html = (res.headers.get('content-type') || '').includes('html') ? (await res.text()).slice(0, 2_000_000) : '';
  return { url, status: res.status, ms: Date.now() - t, html, headers: Object.fromEntries(['strict-transport-security', 'content-security-policy', 'x-frame-options', 'cache-control', 'server'].map((h) => [h, res.headers.get(h)])) };
}
const all = (html, re) => [...html.matchAll(re)];
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(2).find((v) => v !== undefined) ?? null;
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export async function auditWebsite(url) {
  const page = await fetchPublic(url);
  const h = page.html;
  const metas = all(h, /<meta\b[^>]*>/gi).map((m) => m[0]);
  const meta = (n) => { const t = metas.find((m) => (attr(m, 'name') || attr(m, 'property') || '').toLowerCase() === n); return t ? attr(t, 'content') : null; };
  const imgs = all(h, /<img\b[^>]*>/gi).map((m) => m[0]);
  const links = all(h, /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi).map((m) => m[1]);
  const host = new URL(page.url).host;
  const inputs = all(h, /<(input|select|textarea)\b[^>]*>/gi).map((m) => m[0]).filter((t) => !/type\s*=\s*["']?(hidden|submit|button)/i.test(t));
  const body = h.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ');
  const result = {
    url: page.url, ...(page.redirected_from && { redirected_from: page.redirected_from }), http_status: page.status, response_ms: page.ms, https: page.url.startsWith('https:'),
    security_headers: page.headers,
    seo: {
      title: text(h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') || null,
      meta_description: meta('description'), canonical: attr(h.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i)?.[0] || '', 'href'),
      robots: meta('robots'), lang: attr(h.match(/<html\b[^>]*>/i)?.[0] || '', 'lang'), viewport: Boolean(meta('viewport')),
      h1: all(h, /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi).map((m) => text(m[1])).slice(0, 5), h2_count: all(h, /<h2\b/gi).length,
      open_graph: { title: meta('og:title'), description: meta('og:description'), image: meta('og:image') },
      structured_data_types: all(h, /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi).flatMap((m) => { try { const j = JSON.parse(m[1]); return [].concat(j['@graph'] || j).map((x) => x['@type']).flat(); } catch { return ['(invalid JSON-LD)']; } }).slice(0, 10),
      word_count: text(body).split(' ').filter(Boolean).length,
    },
    accessibility_basics: {
      images: imgs.length, images_missing_alt: imgs.filter((t) => attr(t, 'alt') === null).length,
      form_fields: inputs.length, form_fields_without_label_hint: inputs.filter((t) => !attr(t, 'aria-label') && !attr(t, 'id') && !attr(t, 'placeholder')).length,
      links_without_text: all(h, /<a\b[^>]*>(\s*|<img\b[^>]*alt\s*=\s*["']\s*["'][^>]*>\s*)<\/a>/gi).length,
    },
    links: { internal: links.filter((l) => l.startsWith('/') || l.includes(host)).length, external: links.filter((l) => /^https?:/.test(l) && !l.includes(host)).length,
      whatsapp: links.some((l) => /wa\.me|whatsapp/i.test(l)), tel: links.some((l) => l.startsWith('tel:')), mailto: links.some((l) => l.startsWith('mailto:')) },
  };
  if (process.env.PAGESPEED_API_KEY) {
    try { const ps = await pageSpeed(page.url); result.pagespeed_mobile = { scores: ps.scores, lab: ps.lab, fix_first: ps.fix_first }; } catch (err) { result.pagespeed_mobile = { error: err.message }; }
  } else result.pagespeed_mobile = 'not configured (PAGESPEED_API_KEY)';
  return result;
}

// ---------------------------------------------------------------- website prototype files
export const SITE_LIMITS = { files: 8, bytes: 80_000 };
const SAFE_PATH = /^[a-z0-9][a-z0-9-]{0,40}\.(html|css)$/;
/** Strip anything executable: prototypes are static HTML and CSS only. */
export function sanitizeSiteFile(path, content) {
  let c = String(content);
  if (path.endsWith('.css')) return c.replace(/@import[^;]*;?/gi, '').replace(/expression\s*\(/gi, '').replace(/javascript:/gi, '');
  return c.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<(iframe|object|embed|base|meta\s+http-equiv)\b[^>]*>(<\/\1>)?/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

// ---------------------------------------------------------------- tool definitions
const T = {
  audit_website: { name: 'audit_website', description: 'Fetch a public website and return technical SEO (title, meta description, headings, canonical, structured data), accessibility basics (alt text, labels), links (WhatsApp, phone), security headers, response time and Google PageSpeed scores when available. Use it on the client\'s site and on competitors\' sites for audits, QA and reports. Omit url to audit the client\'s linked website.',
    input_schema: { type: 'object', properties: { url: { type: 'string', description: 'https://… (defaults to the client\'s linked website)' } } } },
  refresh_report: { name: 'refresh_report', description: 'Fetch fresh numbers from one of the client\'s connected accounts. Only providers listed as connected in the context work.',
    input_schema: { type: 'object', required: ['provider'], properties: { provider: { type: 'string', enum: Object.keys(PROVIDERS) } } } },
  save_social_posts: { name: 'save_social_posts', description: 'Save the social posts in this deliverable as a publishing schedule for the client\'s Facebook Page. Nothing is published until the client approves this deliverable and the team schedules them. Calling again replaces the saved posts.',
    input_schema: { type: 'object', required: ['posts'], properties: { posts: { type: 'array', maxItems: 30, items: { type: 'object', required: ['text', 'publish_at'],
      properties: { text: { type: 'string', description: 'The post exactly as it should appear' }, link: { type: 'string', description: 'Optional https:// link' }, publish_at: { type: 'string', description: 'YYYY-MM-DD HH:MM in SAST, during sensible hours' } } } } } } },
  list_campaigns: { name: 'list_campaigns', description: 'List the campaigns in the client\'s connected Meta ad account with status and daily budget (rand), plus the account currency and the agreed monthly ad cap.',
    input_schema: { type: 'object', properties: {} } },
  propose_ad_change: { name: 'propose_ad_change', description: 'Propose one change to a Meta campaign for the client to approve: pause, resume, or set a new daily budget (campaign-level budgets only). The client approves each change; it must fit the agreed monthly cap.',
    input_schema: { type: 'object', required: ['campaign_id', 'action', 'reason'], properties: { campaign_id: { type: 'string' }, action: { type: 'string', enum: ['pause', 'resume', 'set_daily_budget'] },
      daily_budget_rand: { type: 'number' }, reason: { type: 'string', description: 'Why, in plain words with the data behind it' } } } },
  write_file: { name: 'write_file', description: `Save one file of the website prototype (static HTML or CSS — no JavaScript, it is stripped). Paths like index.html, about.html, services.html, contact.html, styles.css. Max ${SITE_LIMITS.files} files, ${SITE_LIMITS.bytes / 1000} KB each. Calling again with the same path replaces the file.`,
    input_schema: { type: 'object', required: ['path', 'content'], properties: { path: { type: 'string' }, content: { type: 'string' } } } },
};

/** Which custom tools an agent gets for this draft. */
export function toolsFor(kind, orderId, serviceSlug = '') {
  const out = [T.audit_website];
  const l = linksOf(orderId);
  if (Object.values(PROVIDERS).some((p) => l[p.link] && p.ready())) out.push(T.refresh_report);
  if (kind === 'site') out.push(T.write_file);
  if (kind === 'document' && ['marketing', 'paid-media'].includes(serviceSlug)) out.push(T.save_social_posts);
  if (kind === 'document' && ['marketing', 'paid-media'].includes(serviceSlug) && l.meta_ad_account && process.env.META_ACCESS_TOKEN) out.push(T.list_campaigns, T.propose_ad_change);
  return out;
}

/** Run a custom tool. Returns a JSON-serialisable result; errors are returned, not thrown. */
export async function runTool(name, input, { orderId, draftId }) {
  try {
    if (name === 'audit_website') {
      const url = input?.url || linksOf(orderId).site_url;
      if (!url) return { error: 'No website is linked to this engagement — pass a url.' };
      return await auditWebsite(url);
    }
    if (name === 'refresh_report') {
      const p = PROVIDERS[input?.provider];
      if (!p) return { error: 'Unknown provider' };
      await refreshReport(orderId, input.provider);
      const r = row(db.prepare('SELECT data FROM engagement_reports WHERE order_id = ? AND provider = ? AND error IS NULL ORDER BY id DESC LIMIT 1').get(orderId, input.provider));
      return r ? JSON.parse(r.data) : { error: 'No data returned' };
    }
    if (name === 'save_social_posts') return saveSocialPosts(orderId, draftId, input?.posts);
    if (name === 'list_campaigns') return await campaignsFor(orderId);
    if (name === 'propose_ad_change') return await proposeAdChange(orderId, draftId, input);
    if (name === 'write_file') {
      const path = String(input?.path || '').toLowerCase().replace(/^\/+/, '');
      if (!SAFE_PATH.test(path)) return { error: 'Use a simple file name like index.html, about.html or styles.css' };
      const content = sanitizeSiteFile(path, input?.content || '');
      if (Buffer.byteLength(content) > SITE_LIMITS.bytes) return { error: `File too large (max ${SITE_LIMITS.bytes / 1000} KB)` };
      const exists = db.prepare('SELECT 1 FROM draft_files WHERE draft_id = ? AND path = ?').get(draftId, path);
      if (!exists && db.prepare('SELECT COUNT(*) n FROM draft_files WHERE draft_id = ?').get(draftId).n >= SITE_LIMITS.files) return { error: `Maximum ${SITE_LIMITS.files} files` };
      db.prepare('INSERT INTO draft_files (draft_id, path, content) VALUES (?, ?, ?) ON CONFLICT(draft_id, path) DO UPDATE SET content = excluded.content').run(draftId, path, content);
      return { saved: path, bytes: Buffer.byteLength(content) };
    }
    return { error: `Unknown tool ${name}` };
  } catch (err) {
    return { error: String(err.message || err).slice(0, 300) };
  }
}
