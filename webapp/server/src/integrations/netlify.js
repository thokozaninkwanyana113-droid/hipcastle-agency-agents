// Netlify: deploy an approved website prototype live (static HTML/CSS as a ZIP).
// Personal access token (Applications → Personal access tokens). Deploys: max 3 a minute, 100 a day.
import { getJson, rawFetch } from './http.js';

const API = 'https://api.netlify.com/api/v1';
export const netlifyConfigured = () => Boolean(process.env.NETLIFY_TOKEN);
const auth = () => ({ Authorization: `Bearer ${process.env.NETLIFY_TOKEN}` });

export async function createNetlifySite(name) {
  const slug = String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
  const d = await getJson(`${API}/sites`, { method: 'POST', headers: auth(), body: { name: `${slug}-${Date.now().toString(36)}` }, label: 'Netlify' });
  if (!d.id) throw new Error('Netlify did not return a site id');
  return { id: d.id, url: d.ssl_url || d.url, admin_url: d.admin_url };
}

/** Upload the site ZIP and wait (up to ~60 s) until the deploy is live. */
export async function deployNetlifyZip(siteId, zip) {
  const res = await rawFetch(`${API}/sites/${encodeURIComponent(siteId)}/deploys`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/zip' }, body: zip, signal: AbortSignal.timeout(60_000) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Netlify: ${d.message || res.status}`), { status: 502 });
  let dep = d;
  for (let i = 0; i < 20 && !['ready', 'error'].includes(dep.state); i++) {
    await new Promise((r) => setTimeout(r, Number(process.env.NETLIFY_POLL_MS || 3000)));
    dep = await getJson(`${API}/deploys/${encodeURIComponent(d.id)}`, { headers: auth(), label: 'Netlify' });
  }
  if (dep.state === 'error') throw Object.assign(new Error(`Netlify deploy failed: ${dep.error_message || 'unknown error'}`), { status: 502 });
  if (dep.state !== 'ready') throw Object.assign(new Error('Netlify is still processing the deploy — check again shortly'), { status: 502 });
  return { id: dep.id, url: dep.ssl_url || dep.url || dep.deploy_ssl_url };
}
