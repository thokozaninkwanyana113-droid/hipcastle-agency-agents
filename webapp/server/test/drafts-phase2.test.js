// AI-drafted deliverables, phase 2: every service, agent tools (website audit) and website prototypes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SITE_URL = 'https://hipcastle.test';
const { createApp } = await import('../src/app.js');
const { seed } = await import('../src/seed.js');
const { db } = await import('../src/db.js');
const D = await import('../src/delivery/drafts.js');
const { auditWebsite, sanitizeSiteFile } = await import('../src/delivery/tools.js');
const { previewToken } = await import('../src/delivery/preview.js');
const { setIntegrationFetch } = await import('../src/integrations/http.js');
const { setResolver } = await import('../src/integrations/monitor.js');

let server, root, base, admin, client;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const requests = []; let replies = [];
D.setDraftClient({ messages: { stream: (params) => { requests.push(JSON.parse(JSON.stringify(params))); const r = replies.shift(); return { finalMessage: async () => r }; } } });
const turn = (content, stop = 'tool_use') => ({ stop_reason: stop, usage: { input_tokens: 3000, output_tokens: 900 }, content });
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const SITE_HTML = `<!doctype html><html lang="en"><head><title>Ndlovu Security | Armed response in Pretoria</title><meta name="viewport" content="width=device-width"><meta name="description" content="Armed response and guarding in Pretoria East."></head>
<body><h1>Ndlovu Security</h1><img src="/a.jpg"><img src="/b.jpg" alt="Guard on duty"><a href="https://wa.me/27821234567">WhatsApp</a><form><input name="email"></form></body></html>`;

async function order(slug, tierName) {
  const tier = (await call('GET', `/services/${slug}`)).data.tiers.find((t) => t.tier === tierName);
  const o = (await call('POST', '/orders', { token: client, body: { tier_id: tier.id, brief: `Security company in Pretoria East needing ${slug} work.` } })).data;
  db.prepare("UPDATE orders SET status = 'active' WHERE id = ?").run(o.id);
  return o;
}
const ms = (oid, key) => db.prepare('SELECT * FROM milestones WHERE order_id = ? AND key = ?').get(oid, key);
const settle = async () => { await new Promise((r) => setTimeout(r, 20)); await D.settleDrafts(); };

before(async () => {
  seed({ demo: false, log: () => {} });
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  root = `http://127.0.0.1:${server.address().port}`; base = `${root}/api`;
  admin = (await call('POST', '/auth/login', { body: { email: 'admin@hipcastle.agency', password: 'ChangeMe123!' } })).data.token;
  client = (await call('POST', '/auth/register', { body: { name: 'Sipho Ndlovu', email: 'sipho@example.com', password: 'password123', company: 'Ndlovu Security' } })).data.token;
  setResolver(async (host) => [{ address: host === 'internal.example' ? '10.0.0.8' : '203.0.113.20' }]);
  setIntegrationFetch(async (url) => {
    if (String(url).startsWith('https://ndlovu.example')) return new Response(SITE_HTML, { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response('nope', { status: 404 });
  });
});
after(() => { setIntegrationFetch(null); server.close(); });

test('every service is covered; hands-on and design-studio steps are not drafted; prototypes are sites', async () => {
  const kinds = {};
  for (const [slug, tier] of [['engineering', 'essential'], ['engineering', 'growth'], ['design', 'growth'], ['testing', 'growth'], ['paid-media', 'essential'], ['game-development', 'essential']]) {
    const o = await order(slug, tier);
    for (const m of db.prepare('SELECT * FROM milestones WHERE order_id = ?').all(o.id)) kinds[`${slug}:${m.key.replace(/_c\d+$/, '')}`] = D.draftKind(m);
  }
  assert.equal(kinds['engineering:design'], 'site');
  assert.equal(kinds['design:screens'], 'site');
  for (const k of ['engineering:requirements', 'engineering:architecture', 'engineering:qa', 'engineering:security', 'engineering:handover', 'design:research', 'design:system', 'testing:plan', 'testing:report', 'paid-media:audit', 'game-development:gdd']) {
    assert.equal(kinds[k], 'document', k);
  }
  for (const k of ['engineering:build1', 'engineering:launch', 'design:concepts', 'design:files', 'testing:functional', 'paid-media:build', 'game-development:prototype', 'engineering:intake']) {
    assert.ok(!kinds[k], `${k} is hands-on`);
  }
});

test('audit_website: real technical SEO and accessibility findings, and never a private address', async () => {
  const a = await auditWebsite('https://ndlovu.example/');
  assert.equal(a.http_status, 200);
  assert.equal(a.seo.title, 'Ndlovu Security | Armed response in Pretoria');
  assert.equal(a.seo.meta_description, 'Armed response and guarding in Pretoria East.');
  assert.deepEqual(a.seo.h1, ['Ndlovu Security']);
  assert.equal(a.accessibility_basics.images_missing_alt, 1);
  assert.equal(a.accessibility_basics.form_fields_without_label_hint, 1);
  assert.equal(a.links.whatsapp, true);
  assert.equal(a.seo.lang, 'en');
  await assert.rejects(auditWebsite('http://internal.example/'), /Private address/);
  await assert.rejects(auditWebsite('http://127.0.0.1:4000/api/health'), /Private address/);
});

test('a QA report agent audits the linked site with its tool, then writes the report', async () => {
  const o = await order('engineering', 'essential');
  await call('PUT', `/engagements/${o.id}/links`, { token: admin, body: { site_url: 'https://ndlovu.example' } });
  const qa = ms(o.id, 'qa');
  replies = [
    turn([{ type: 'text', text: 'Auditing the site first.' }, use('t1', 'audit_website', {})]),
    turn([use('t2', 'audit_website', { url: 'http://internal.example/admin' })]),
    turn([{ type: 'text', text: `# QA & Release Readiness — Ndlovu Security\n\n## Summary\nThe homepage loads and has a clear title. One image is missing alt text and the email field has no label.\n\n## Findings\n| Check | Result |\n|---|---|\n| Title | OK |\n| Images without alt | 1 |\n\n## Fix before launch\n- Add alt text\n- Label the email field` }], 'end_turn'),
  ];
  const r = await call('POST', `/drafts/orders/${o.id}/milestones/${qa.id}/generate`, { token: admin, body: {} });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  await settle();
  const sent = requests.slice(-3);
  assert.ok(sent[0].tools.some((t) => t.name === 'audit_website'));
  assert.ok(sent[0].tools.some((t) => t.type === 'web_fetch_20260209'));
  assert.equal(sent[0].tools.some((t) => t.name === 'write_file'), false, 'documents cannot write files');
  assert.match(sent[0].messages[0].content, /https:\/\/ndlovu\.example \(use audit_website/);
  const res1 = sent[1].messages.at(-1).content[0];
  assert.equal(res1.type, 'tool_result');
  assert.match(res1.content, /"images_missing_alt":1/);
  const res2 = sent[2].messages.at(-1).content[0];
  assert.equal(res2.is_error, true, 'private address refused inside the agent loop');
  const d = (await call('GET', `/drafts/${r.data.id}`, { token: admin })).data;
  assert.equal(d.status, 'ready');
  assert.equal(d.kind, 'document');
  assert.equal(d.title, 'QA & Release Readiness — Ndlovu Security');
  assert.doesNotMatch(d.body, /Auditing the site first/);
});

test('website prototype: pages saved through the tool, scripts stripped, signed sandboxed preview, ZIP, send gate', async () => {
  const o = await order('engineering', 'essential');
  const design = ms(o.id, 'design');
  replies = [
    turn([use('w1', 'write_file', { path: 'index.html', content: '<!doctype html><html lang="en"><head><link rel="stylesheet" href="styles.css"><title>Ndlovu Security</title></head><body onload="steal()"><h1>Armed response in Pretoria East</h1><script>fetch("/api/auth/me")</script><a href="javascript:alert(1)">x</a><a href="about.html">About</a><p>Call [CLIENT INPUT: phone number]</p></body></html>' }),
      use('w2', 'write_file', { path: 'styles.css', content: '@import url(https://evil.test/x.css); body{font-family:Inter,sans-serif}' }),
      use('w3', 'write_file', { path: '../../etc/passwd', content: 'x' })]),
    turn([use('w4', 'write_file', { path: 'about.html', content: '<h1>About us</h1>' })]),
    turn([{ type: 'text', text: '# Website prototype — Ndlovu Security\n\nThree pages: home, about and styles. Needs the phone number and service areas from the client.' }], 'end_turn'),
  ];
  const r = await call('POST', `/drafts/orders/${o.id}/milestones/${design.id}/generate`, { token: admin, body: {} });
  assert.equal(r.status, 202);
  await settle();
  const p0 = requests.at(-3);
  assert.ok(p0.tools.some((t) => t.name === 'write_file'));
  assert.equal(p0.max_tokens, 32000);
  assert.match(p0.system[0].text, /clickable website prototype/);
  assert.equal(requests.at(-2).messages.at(-1).content.find((c) => c.tool_use_id === 'w3').is_error, true, 'path traversal refused');
  const d = (await call('GET', `/drafts/${r.data.id}`, { token: admin })).data;
  assert.equal(d.status, 'ready', d.error);
  assert.equal(d.kind, 'site');
  assert.deepEqual(d.files.map((f) => f.path), ['index.html', 'about.html', 'styles.css']);
  const index = d.files.find((f) => f.path === 'index.html').content;
  assert.doesNotMatch(index, /<script|onload|javascript:/i);
  assert.doesNotMatch(d.files.find((f) => f.path === 'styles.css').content, /@import/);

  // Preview: signed, sandboxed, no scripts
  const prev = await fetch(`${root}/p/${d.id}/${previewToken(d.id)}/index.html`);
  assert.equal(prev.status, 200);
  assert.match(prev.headers.get('content-security-policy'), /sandbox/);
  assert.match(prev.headers.get('content-security-policy'), /default-src 'none'/);
  const css = await fetch(`${root}/p/${d.id}/${previewToken(d.id)}/styles.css`);
  assert.match(css.headers.get('content-type'), /text\/css/);
  assert.equal(css.headers.get('cross-origin-resource-policy'), 'cross-origin', 'the sandboxed page can load its stylesheet');
  assert.equal((await fetch(`${root}/p/${d.id}/wrongtoken123/index.html`)).status, 404);
  assert.equal((await fetch(`${root}/p/${d.id}/${previewToken(d.id)}/missing.html`)).status, 404);
  assert.match(d.preview_url, new RegExp(`/p/${d.id}/${previewToken(d.id)}/index.html$`));

  // ZIP hand-off
  const zip = await fetch(`${base}/drafts/${d.id}/zip`, { headers: { authorization: `Bearer ${admin}` } });
  const buf = Buffer.from(await zip.arrayBuffer());
  assert.equal(buf.slice(0, 2).toString(), 'PK');
  assert.ok(buf.includes(Buffer.from('about.html')));

  // Send gate: placeholders inside pages block sending; staff edits a file, then sends
  const blocked = await call('POST', `/drafts/${d.id}/send`, { token: admin, body: { reviewed: true } });
  assert.equal(blocked.data.code, 'unresolved_markers');
  const edit = await call('PUT', `/drafts/${d.id}/files/index.html`, { token: admin, body: { content: index.replace('[CLIENT INPUT: phone number]', '012 345 6789') + '<script>x()</script>' } });
  assert.equal(edit.status, 200);
  assert.doesNotMatch(edit.data.files.find((f) => f.path === 'index.html').content, /<script/, 'staff edits are sanitised too');
  assert.equal((await call('POST', `/drafts/${d.id}/send`, { token: admin, body: { reviewed: true } })).status, 200);
  const cv = (await call('GET', `/drafts/${d.id}`, { token: client })).data;
  assert.ok(cv.preview_url);
  assert.equal(cv.files[0].content, undefined, 'clients get the preview, not the raw files');
  assert.equal(ms(o.id, 'design').status, 'awaiting_client');
});

test('a revised prototype starts from the previous files; missing index.html fails clearly', async () => {
  const o = await order('engineering', 'essential');
  const design = ms(o.id, 'design');
  replies = [turn([use('a', 'write_file', { path: 'index.html', content: '<h1>v1</h1>' })]), turn([{ type: 'text', text: '# Prototype v1\n\nHome page only.' }], 'end_turn')];
  const first = (await call('POST', `/drafts/orders/${o.id}/milestones/${design.id}/generate`, { token: admin, body: {} })).data;
  await settle();
  replies = [turn([use('b', 'write_file', { path: 'contact.html', content: '<h1>Contact</h1>' })]), turn([{ type: 'text', text: '# Prototype v2\n\nAdded contact page.' }], 'end_turn')];
  const second = (await call('POST', `/drafts/orders/${o.id}/milestones/${design.id}/generate`, { token: admin, body: { instructions: 'Add a contact page' } })).data;
  await settle();
  assert.match(requests.at(-2).messages[0].content, /Current prototype files[\s\S]*index\.html[\s\S]*<h1>v1<\/h1>/);
  const files = (await call('GET', `/drafts/${second.id}`, { token: admin })).data.files.map((f) => f.path);
  assert.deepEqual(files.sort(), ['contact.html', 'index.html']);
  assert.ok(first.id < second.id);

  const o2 = await order('engineering', 'essential');
  replies = [turn([use('c', 'write_file', { path: 'about.html', content: '<h1>About</h1>' })]), turn([{ type: 'text', text: '# Notes\n\nOnly about.' }], 'end_turn')];
  const bad = (await call('POST', `/drafts/orders/${o2.id}/milestones/${ms(o2.id, 'design').id}/generate`, { token: admin, body: {} })).data;
  await settle();
  const f = (await call('GET', `/drafts/${bad.id}`, { token: admin })).data;
  assert.equal(f.status, 'failed');
  assert.match(f.error, /index\.html/);
  assert.equal(sanitizeSiteFile('x.html', '<iframe src="https://evil.test"></iframe><img src=x onerror=alert(1)>'), '<img src=x>');
});
