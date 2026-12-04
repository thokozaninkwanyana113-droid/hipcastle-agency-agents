// Specialist Handbook: house standards, SA reference, deliverable specs, client dossier, lessons
// (team memory) and the self-review pass.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SITE_URL = 'https://hipcastle.test';
const { createApp } = await import('../src/app.js');
const { seed } = await import('../src/seed.js');
const { db } = await import('../src/db.js');
const D = await import('../src/delivery/drafts.js');
const H = await import('../src/delivery/handbook.js');
const { buildPlan } = await import('../src/playbooks.js');

let server, base, admin, staff, client;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const streams = []; const creates = []; let reviewReply = null;
const DOC = `# Marketing & SEO audit — Ndlovu Security\n\n## Executive summary\n${'Ndlovu Security is well known locally but hard to find online; three fixes come first. '.repeat(4)}\n\n## Next steps\n- Claim the Google Business Profile`;
D.setDraftClient({ messages: {
  stream: (p) => { streams.push(JSON.parse(JSON.stringify(p))); return { finalMessage: async () => ({ stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: DOC }] }) }; },
  create: async (p) => { creates.push(JSON.parse(JSON.stringify(p))); if (reviewReply instanceof Error) throw reviewReply; return reviewReply; },
} });
const settle = async () => { await new Promise((r) => setTimeout(r, 20)); await D.settleDrafts(); };

before(async () => {
  seed({ demo: false, log: () => {} });
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  admin = (await call('POST', '/auth/login', { body: { email: 'admin@hipcastle.agency', password: 'ChangeMe123!' } })).data.token;
  client = (await call('POST', '/auth/register', { body: { name: 'Sipho Ndlovu', email: 'sipho@example.com', password: 'password123', company: 'Ndlovu Security' } })).data.token;
  await call('POST', '/auth/register', { body: { name: 'Lerato Staff', email: 'lerato@hipcastle.agency', password: 'password123' } });
  db.prepare("UPDATE users SET role = 'staff' WHERE email = 'lerato@hipcastle.agency'").run();
  staff = (await call('POST', '/auth/login', { body: { email: 'lerato@hipcastle.agency', password: 'password123' } })).data.token;
});
after(() => server.close());

async function order(slug, tier = 'essential') {
  const t = (await call('GET', `/services/${slug}`)).data.tiers.find((x) => x.tier === tier);
  const o = (await call('POST', '/orders', { token: client, body: { tier_id: t.id, brief: `Security company in Pretoria East — ${slug} engagement.` } })).data;
  db.prepare("UPDATE orders SET status = 'active' WHERE id = ?").run(o.id);
  return o;
}

test('every draftable deliverable on every service maps to a specific spec', () => {
  const unmapped = []; let checked = 0;
  for (const svc of D.DRAFT_SERVICES) for (const [tier, billing] of [['essential', 'once'], ['growth', 'once'], ['enterprise', 'monthly'], ['essential', 'monthly']]) {
    let p; try { p = buildPlan(svc, tier, billing, 30, 'core'); } catch { continue; }
    for (const m of p.milestones) {
      const kind = D.draftKind({ ...m, agent_slug: m.agent }, { service_slug: svc });
      checked++;
      if (!kind) continue;
      const type = H.specTypeFor(svc, m.key, kind);
      if (type === 'general') unmapped.push(`${svc}:${m.key}`);
      assert.ok(H.SPECS[type], `${svc}:${m.key} → ${type}`);
    }
  }
  assert.ok(checked > 100, `examined ${checked} milestones`);
  assert.deepEqual([...new Set(unmapped)], [], 'no deliverable falls back to the generic spec');
  assert.equal(H.specTypeFor('paid-media', 'audit'), 'ads_audit');
  assert.equal(H.specTypeFor('testing', 'report'), 'qa_report');
  assert.equal(H.specTypeFor('marketing', 'report_c3'), 'kpi_report');
});

test('specialists are briefed with house standards, SA reference, the spec, approved lessons and a client dossier', async () => {
  // A released brand kit from an earlier design engagement for the same client.
  const design = await order('design');
  db.prepare("INSERT INTO design_projects (order_id, brief, directions, kit_released_at) VALUES (?, '{}', ?, datetime('now'))").run(design.id,
    JSON.stringify([{ name: 'Shield', idea: 'x', palette: ['#0b1b3a', '#f2b33d'], fonts: { heading: 'Montserrat', body: 'Inter' }, prompt: 'x' }]));
  db.prepare("INSERT INTO design_assets (order_id, direction, kind, variant, title, mime, data, bytes, source) VALUES (?, 0, 'final', 'primary', 'Primary', 'image/svg+xml', ?, 10, 'upload')")
    .run(design.id, Buffer.from('<svg><rect fill="#0b1b3a"/><path fill="#f2b33d"/></svg>'));
  db.prepare("UPDATE milestones SET client_feedback = 'Please make the shield bolder.' WHERE order_id = ? AND key = 'concepts'").run(design.id);
  db.prepare("INSERT INTO specialist_lessons (service_slug, spec_type, lesson, status) VALUES ('marketing', 'audit', 'Always benchmark against two named local competitors.', 'active')").run();
  db.prepare("INSERT INTO specialist_lessons (service_slug, spec_type, lesson, status) VALUES (NULL, NULL, 'Put the price of every recommendation in rand.', 'active')").run();
  db.prepare("INSERT INTO specialist_lessons (service_slug, spec_type, lesson, status) VALUES ('marketing', 'audit', 'NOT YET APPROVED lesson text', 'proposed')").run();
  db.prepare("INSERT INTO specialist_lessons (service_slug, spec_type, lesson, status) VALUES ('sales', 'icp', 'Lesson for another service', 'active')").run();

  const o = await order('marketing');
  const m = db.prepare("SELECT id FROM milestones WHERE order_id = ? AND key = 'audit'").get(o.id);
  reviewReply = { content: [{ type: 'tool_use', name: 'record_review', input: { score: 4, summary: 'Solid audit; competitor section thin.', checks: [{ item: 'Baseline metrics recorded', met: false, note: 'No baseline for reviews' }, { item: 'Prioritised fixes', met: true }], risks: ['Search-volume claim has no source'] } }] };
  const r = await call('POST', `/drafts/orders/${o.id}/milestones/${m.id}/generate`, { token: admin, body: {} });
  await settle();
  const p = streams.at(-1);
  assert.equal(p.system.length, 2);
  assert.equal(p.system[0].cache_control.type, 'ephemeral', 'stable briefing is cached');
  assert.equal(p.system[1].cache_control, undefined);
  assert.match(p.system[0].text, /How we work at Hipcastle/);
  assert.match(p.system[0].text, /South African business reference[\s\S]*VAT 15%/);
  assert.match(p.system[1].text, /Deliverable spec: Audit[\s\S]*Prioritised fixes/);
  assert.match(p.system[1].text, /two named local competitors/);
  assert.match(p.system[1].text, /price of every recommendation in rand/, 'global lessons apply everywhere');
  assert.doesNotMatch(p.system[1].text, /NOT YET APPROVED|another service/, 'only approved, relevant lessons');
  const u = p.messages[0].content;
  assert.match(u, /# Client dossier[\s\S]*Brand kit[\s\S]*#0b1b3a[\s\S]*Montserrat/);
  assert.match(u, /Other work for this client[\s\S]*Design & Brand/);
  assert.match(u, /<client_history untrusted="true">[\s\S]*shield bolder/);

  // Self-review stored for staff, hidden from clients
  const d = (await call('GET', `/drafts/${r.data.id}`, { token: admin })).data;
  const review = JSON.parse(d.review);
  assert.equal(review.score, 4);
  assert.equal(review.spec, 'Audit');
  assert.equal(review.checks[0].met, false);
  assert.match(review.risks[0], /no source/);
  assert.equal(creates.at(-1).tool_choice.name, 'record_review');
  assert.match(creates.at(-1).messages[0].content, /Deliverable spec: Audit[\s\S]*Draft to review[\s\S]*Ndlovu Security/);
  await call('POST', `/drafts/${r.data.id}/send`, { token: admin, body: { reviewed: true } });
  assert.equal((await call('GET', `/drafts/${r.data.id}`, { token: client })).data.review, undefined, 'clients never see the internal review');
});

test('a failed self-review never blocks the draft; it can be switched off', async () => {
  const o = await order('marketing');
  const m = db.prepare("SELECT id FROM milestones WHERE order_id = ? AND key = 'calendar'").get(o.id);
  reviewReply = new Error('overloaded');
  const r = await call('POST', `/drafts/orders/${o.id}/milestones/${m.id}/generate`, { token: admin, body: {} });
  await settle();
  const d = (await call('GET', `/drafts/${r.data.id}`, { token: admin })).data;
  assert.equal(d.status, 'ready');
  assert.equal(d.review, null);
  assert.ok(db.prepare("SELECT 1 FROM events WHERE type = 'delivery.review_skipped'").get());
  process.env.DELIVERY_SELF_REVIEW = 'off';
  const n = creates.length;
  await call('POST', `/drafts/orders/${o.id}/milestones/${m.id}/generate`, { token: admin, body: {} });
  await settle();
  assert.equal(creates.length, n, 'no review call when switched off');
  delete process.env.DELIVERY_SELF_REVIEW;
});

test('client change requests become proposed lessons; staff approve them into the team memory', async () => {
  const o = await order('marketing');
  const m = db.prepare("SELECT * FROM milestones WHERE order_id = ? AND key = 'audit'").get(o.id);
  db.prepare("UPDATE milestones SET status = 'awaiting_client' WHERE id = ?").run(m.id);
  await call('POST', `/orders/${o.id}/milestones/${m.id}/changes`, { token: client, body: { feedback: 'Too generic — compare us with Fidelity and ADT in Pretoria East.' } });
  await new Promise((r) => setTimeout(r, 30));
  const hb = (await call('GET', '/admin/handbook', { token: staff })).data;
  const proposed = hb.lessons.find((l) => l.status === 'proposed' && /Fidelity and ADT/.test(l.lesson));
  assert.ok(proposed);
  assert.equal(proposed.source, 'client_feedback');
  assert.equal(proposed.spec_type, 'audit');
  const ok = await call('PATCH', `/admin/handbook/lessons/${proposed.id}`, { token: staff, body: { lesson: 'Name the client’s real local competitors and compare them directly.', status: 'active' } });
  assert.equal(ok.data.status, 'active');
  assert.ok(H.lessonsFor('marketing', 'audit').includes('Name the client’s real local competitors and compare them directly.'));
  assert.equal((await call('POST', '/admin/handbook/lessons', { token: staff, body: { lesson: 'x' } })).status, 400);
  assert.equal((await call('POST', '/admin/handbook/lessons', { token: staff, body: { lesson: 'Use SAST times in every schedule.', spec_type: 'nonsense' } })).status, 400);
  const add = await call('POST', '/admin/handbook/lessons', { token: staff, body: { lesson: 'Use SAST times in every schedule.', spec_type: 'content_calendar' } });
  assert.equal(add.status, 201);
  await call('PATCH', `/admin/handbook/lessons/${add.data.id}`, { token: staff, body: { status: 'archived' } });
  assert.ok(!H.lessonsFor('marketing', 'content_calendar').includes('Use SAST times in every schedule.'), 'archived lessons are not used');
  assert.equal((await call('GET', '/admin/handbook', { token: client })).status, 403);
});

test('house standards and SA reference are editable by admins only, and can be reset', async () => {
  assert.equal((await call('PUT', '/admin/handbook/texts', { token: staff, body: { house: 'x' } })).status, 403);
  const up = await call('PUT', '/admin/handbook/texts', { token: admin, body: { house: '# Our standards\n\nAlways quote in rand and SAST.' } });
  assert.equal(up.status, 200);
  assert.equal(H.houseStandards(), '# Our standards\n\nAlways quote in rand and SAST.');
  const hb = (await call('GET', '/admin/handbook', { token: admin })).data;
  assert.equal(hb.house_is_default, false);
  assert.ok(hb.specs.length >= 25);
  await call('PUT', '/admin/handbook/texts', { token: admin, body: { reset: 'house' } });
  assert.equal(H.houseStandards(), H.DEFAULT_HOUSE);
  const site = (await call('GET', '/site')).data;
  assert.equal(site.handbook_house, undefined, 'handbook texts are private');
});
