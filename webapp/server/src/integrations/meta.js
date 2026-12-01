// Meta: ad performance for Paid Advertising clients (Marketing API insights, read-only) and
// WhatsApp Business Cloud API messages for clients who opt in.
import { getJson } from './http.js';

const V = () => process.env.META_GRAPH_VERSION || 'v25.0';
const GRAPH = () => `https://graph.facebook.com/${V()}`;

// ---------------------------------------------------------------- Ads insights
export const metaAdsConfigured = () => Boolean(process.env.META_ACCESS_TOKEN);
export const adAccountOk = (v) => /^\d{5,20}$/.test(String(v || '').replace(/^act_/, ''));
const LEADS = ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead', 'contact_total', 'onsite_conversion.messaging_conversation_started_7d'];

export async function metaAdsInsights(account) {
  if (!metaAdsConfigured()) throw Object.assign(new Error('Add META_ACCESS_TOKEN (a system user token with ads_read) to read ad accounts.'), { status: 400 });
  const id = String(account).replace(/^act_/, '');
  if (!adAccountOk(id)) throw Object.assign(new Error('Use the numeric ad account ID'), { status: 400 });
  const auth = { Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}` };
  const q = new URLSearchParams({ fields: 'spend,impressions,reach,clicks,ctr,cpc,actions,account_currency', date_preset: 'last_30d' });
  const [tot, camps] = await Promise.all([
    getJson(`${GRAPH()}/act_${id}/insights?${q}`, { headers: auth, label: 'Meta Ads' }),
    getJson(`${GRAPH()}/act_${id}/insights?${new URLSearchParams({ fields: 'campaign_name,spend,clicks,ctr,actions', date_preset: 'last_30d', level: 'campaign', limit: '10' })}`, { headers: auth, label: 'Meta Ads' }),
  ]);
  const leadsOf = (r) => (r?.actions || []).filter((a) => LEADS.includes(a.action_type)).reduce((s, a) => s + Number(a.value || 0), 0);
  const t = tot.data?.[0] || {};
  const spend = Number(t.spend || 0); const leads = leadsOf(t);
  return {
    account: id, period: 'last 30 days', currency: t.account_currency || 'ZAR',
    totals: { spend, impressions: Number(t.impressions || 0), reach: Number(t.reach || 0), clicks: Number(t.clicks || 0), ctr: Math.round(Number(t.ctr || 0) * 100) / 100, cpc: Math.round(Number(t.cpc || 0) * 100) / 100, leads, cost_per_lead: leads ? Math.round((spend / leads) * 100) / 100 : null },
    campaigns: (camps.data || []).map((c) => ({ name: c.campaign_name, spend: Number(c.spend || 0), clicks: Number(c.clicks || 0), ctr: Math.round(Number(c.ctr || 0) * 100) / 100, leads: leadsOf(c) })).sort((a, b) => b.spend - a.spend),
  };
}

// ---------------------------------------------------------------- WhatsApp Cloud API
export const whatsappConfigured = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
/** SA numbers to E.164 digits: 082 123 4567 → 27821234567. Returns null if it isn't a mobile number. */
export function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0') && d.length === 10) d = `27${d.slice(1)}`;
  return /^\d{10,15}$/.test(d) ? d : null;
}
export async function sendWhatsappTemplate(to, template, params, lang = process.env.WHATSAPP_TEMPLATE_LANG || 'en') {
  if (!whatsappConfigured()) throw Object.assign(new Error('WhatsApp is not configured'), { status: 400 });
  const d = await getJson(`${GRAPH()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST', label: 'WhatsApp', headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
    body: { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template',
      template: { name: template, language: { code: lang }, components: params.length ? [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: String(p).slice(0, 900) })) }] : [] } },
  });
  return d.messages?.[0]?.id || null;
}

// ---------------------------------------------------------------- Phase 3: Page publishing and ad changes
// The same system-user token works when the client has assigned their Page / ad account to the agency's
// Business Manager with the right tasks (Pages: create content; ads: manage campaigns).
export const metaPagesConfigured = () => Boolean(process.env.META_ACCESS_TOKEN);
export const metaAdsWriteConfigured = () => Boolean(process.env.META_ACCESS_TOKEN) && process.env.META_ADS_WRITE === 'on';
const auth = () => ({ Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}` });
const pageTokens = new Map();

async function pageToken(pageId) {
  const hit = pageTokens.get(pageId);
  if (hit && hit.exp > Date.now()) return hit.token;
  let token = process.env.META_ACCESS_TOKEN;
  try {
    const d = await getJson(`${GRAPH()}/${encodeURIComponent(pageId)}?fields=access_token`, { headers: auth(), label: 'Meta Pages' });
    if (d.access_token) token = d.access_token;
  } catch { /* fall back to the system-user token */ }
  pageTokens.set(pageId, { token, exp: Date.now() + 30 * 60e3 });
  return token;
}

/** Publish a text (and optional link) post on a Facebook Page. Returns the post id. */
export async function publishPagePost(pageId, { message, link }) {
  if (!/^\d{5,25}$/.test(String(pageId))) throw new Error('Invalid Facebook Page ID');
  const token = await pageToken(pageId);
  const d = await getJson(`${GRAPH()}/${pageId}/feed`, { method: 'POST', label: 'Facebook Page', headers: { Authorization: `Bearer ${token}` }, body: { message, ...(link && { link }) } });
  if (!d.id) throw new Error('Facebook did not return a post id');
  return d.id;
}

const accountId = (a) => String(a).replace(/^act_/, '');
export async function adAccountCurrency(account) {
  const d = await getJson(`${GRAPH()}/act_${accountId(account)}?fields=currency`, { headers: auth(), label: 'Meta Ads' });
  return d.currency || null;
}
/** Campaigns with daily budgets in rand (Meta budgets are in the currency's minor unit: ZAR offset 100). */
export async function listCampaigns(account) {
  const q = new URLSearchParams({ fields: 'id,name,status,effective_status,daily_budget', limit: '100' });
  const d = await getJson(`${GRAPH()}/act_${accountId(account)}/campaigns?${q}`, { headers: auth(), label: 'Meta Ads' });
  return (d.data || []).map((c) => ({ id: String(c.id), name: c.name, status: c.status, effective_status: c.effective_status,
    daily_budget_rand: c.daily_budget != null && c.daily_budget !== '' ? Number(c.daily_budget) / 100 : null }));
}
/** Change a campaign. Budget changes are read back and reverted if Meta stored a different amount. */
export async function updateCampaign(campaignId, params) {
  if (!/^\d{5,25}$/.test(String(campaignId))) throw new Error('Invalid campaign ID');
  const prev = params.daily_budget ? await getJson(`${GRAPH()}/${campaignId}?fields=daily_budget`, { headers: auth(), label: 'Meta Ads' }) : null;
  await getJson(`${GRAPH()}/${campaignId}`, { method: 'POST', label: 'Meta Ads', headers: auth(), body: params });
  if (params.daily_budget) {
    const now = await getJson(`${GRAPH()}/${campaignId}?fields=daily_budget`, { headers: auth(), label: 'Meta Ads' });
    if (String(now.daily_budget) !== String(params.daily_budget)) {
      if (prev?.daily_budget) await getJson(`${GRAPH()}/${campaignId}`, { method: 'POST', label: 'Meta Ads', headers: auth(), body: { daily_budget: String(prev.daily_budget) } }).catch(() => {});
      throw new Error(`Meta stored a different budget (${now.daily_budget}) than requested (${params.daily_budget}); the previous budget was restored`);
    }
  }
  return true;
}
