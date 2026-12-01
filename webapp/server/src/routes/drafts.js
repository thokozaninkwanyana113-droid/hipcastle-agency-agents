// Deliverable drafts: staff generate, review, edit and send; clients read what was sent.
import { Router } from 'express';
import { db, row, rows } from '../db.js';
import { body, id, z } from '../validate.js';
import { authenticate, isStaff, requireRole } from '../auth.js';
import { logEvent } from '../events.js';
import { canonicalUrl } from '../urls.js';
import { getSettings } from '../settings.js';
import { guardFields } from '../guard.js';
import * as P from '../pipeline.js';
import { DELIVERY_MODEL, draftKind, draftsAvailable, MAX_DRAFTS_PER_ORDER, startDraft, UNRESOLVED } from '../delivery/drafts.js';
import { previewUrl, zipFiles } from '../delivery/preview.js';
import { sanitizeSiteFile, SITE_LIMITS } from '../delivery/tools.js';

const r = Router();
r.use(authenticate);
const staffOnly = requireRole('admin', 'staff');
const fail = (res, err) => res.status(err.status || 500).json({ error: err.message });
const J = (v, d) => { try { return JSON.parse(v); } catch { return d; } };

function loadOrder(req, res) {
  const oid = id(req.params.orderId);
  const o = oid && row(db.prepare('SELECT id, reference, user_id, status FROM orders WHERE id = ?').get(oid));
  if (!o || (!isStaff(req.user) && o.user_id !== req.user.id)) { res.status(404).json({ error: 'Engagement not found' }); return null; }
  return o;
}
const SELECT = `SELECT d.*, m.title AS milestone_title, m.status AS milestone_status, m.deliverable, a.name AS agent_name, a.emoji AS agent_emoji,
  rv.name AS reviewer_name FROM deliverable_drafts d JOIN milestones m ON m.id = d.milestone_id LEFT JOIN agents a ON a.slug = d.agent_slug
  LEFT JOIN users rv ON rv.id = d.reviewed_by`;
const filesOf = (id, withContent = false) => rows(db.prepare(`SELECT path, ${withContent ? 'content, ' : ''}length(content) AS bytes FROM draft_files WHERE draft_id = ? ORDER BY path = 'index.html' DESC, path`).all(id));
const siteExtras = (d, withContent) => (d.kind === 'site' ? { preview_url: ['ready', 'sent'].includes(d.status) ? previewUrl(d.id) : null, files: filesOf(d.id, withContent) } : {});
const clientView = (d) => ({ id: d.id, kind: d.kind, milestone_id: d.milestone_id, milestone_title: d.milestone_title, title: d.title, body: d.body, sources: J(d.sources, []),
  sent_at: d.sent_at, reviewer_name: d.reviewer_name, agent_name: d.agent_name, ...siteExtras(d, false) });

r.get('/orders/:orderId', (req, res) => {
  const o = loadOrder(req, res); if (!o) return;
  if (!isStaff(req.user)) return res.json({ drafts: rows(db.prepare(`${SELECT} WHERE d.order_id = ? AND d.status = 'sent' ORDER BY d.sent_at DESC`).all(o.id)).map(clientView) });
  const ms = rows(db.prepare('SELECT * FROM milestones WHERE order_id = ? ORDER BY cycle, position').all(o.id)).map((m) => ({ ...m, kind: draftKind(m) })).filter((m) => m.kind);
  res.json({
    available: draftsAvailable(), model: DELIVERY_MODEL, auto: getSettings().auto_drafts !== false,
    used: db.prepare('SELECT COUNT(*) n FROM deliverable_drafts WHERE order_id = ?').get(o.id).n, limit: MAX_DRAFTS_PER_ORDER,
    milestones: ms.map((m) => ({ id: m.id, title: m.title, deliverable: m.deliverable, status: m.status, agent_slug: m.agent_slug, cycle: m.cycle, client_feedback: m.client_feedback, kind: m.kind })),
    drafts: rows(db.prepare(`${SELECT} WHERE d.order_id = ? AND d.status <> 'discarded' ORDER BY d.id DESC`).all(o.id)).map((d) => ({ ...d, sources: J(d.sources, []), ...siteExtras(d, false) })),
  });
});

r.post('/orders/:orderId/milestones/:mid/generate', staffOnly, body(z.object({ instructions: z.string().trim().max(2000).optional().default('') })), guardFields('instructions'), (req, res) => {
  const o = loadOrder(req, res); if (!o) return;
  const m = row(db.prepare('SELECT id FROM milestones WHERE id = ? AND order_id = ?').get(id(req.params.mid), o.id));
  if (!m) return res.status(404).json({ error: 'Milestone not found' });
  try { res.status(202).json(startDraft(m.id, { actorId: req.user.id, instructions: req.body.instructions })); } catch (err) { fail(res, err); }
});

const loadDraft = (req, res) => {
  const d = id(req.params.id) && row(db.prepare(`${SELECT} WHERE d.id = ?`).get(id(req.params.id)));
  const o = d && row(db.prepare('SELECT id, reference, user_id, status FROM orders WHERE id = ?').get(d.order_id));
  if (!d || !o || (!isStaff(req.user) && (o.user_id !== req.user.id || d.status !== 'sent'))) { res.status(404).json({ error: 'Deliverable not found' }); return {}; }
  return { d, o };
};
r.get('/:id', (req, res) => {
  const { d } = loadDraft(req, res); if (!d) return;
  res.json(isStaff(req.user) ? { ...d, sources: J(d.sources, []), ...siteExtras(d, true) } : clientView(d));
});

// Staff edit one prototype file (same rules as the agent: static HTML/CSS only).
r.put('/:id/files/:path', staffOnly, body(z.object({ content: z.string().max(SITE_LIMITS.bytes) })), (req, res) => {
  const { d } = loadDraft(req, res); if (!d) return;
  if (d.kind !== 'site' || d.status !== 'ready') return res.status(409).json({ error: 'Only prototype drafts that are ready can be edited' });
  const path = String(req.params.path).toLowerCase();
  if (!db.prepare('SELECT 1 FROM draft_files WHERE draft_id = ? AND path = ?').get(d.id, path)) return res.status(404).json({ error: 'File not found' });
  db.prepare('UPDATE draft_files SET content = ? WHERE draft_id = ? AND path = ?').run(sanitizeSiteFile(path, req.body.content), d.id, path);
  db.prepare("UPDATE deliverable_drafts SET reviewed_by = ?, updated_at = datetime('now') WHERE id = ?").run(req.user.id, d.id);
  res.json({ ...d, ...siteExtras(d, true) });
});

// Hand-off: the prototype as a ZIP (staff, or the client once it was sent to them).
r.get('/:id/zip', (req, res) => {
  const { d } = loadDraft(req, res); if (!d) return;
  if (d.kind !== 'site') return res.status(404).json({ error: 'Not a website prototype' });
  const name = d.title.replace(/[^\w-]+/g, '-').toLowerCase().slice(0, 60) || 'prototype';
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}.zip"` }).send(zipFiles(filesOf(d.id, true)));
});

r.patch('/:id', staffOnly, body(z.object({ title: z.string().trim().min(3).max(200).optional(), body: z.string().trim().min(50).max(200000).optional() })), (req, res) => {
  const { d } = loadDraft(req, res); if (!d) return;
  if (d.status !== 'ready') return res.status(409).json({ error: `Only drafts that are ready can be edited (this one is ${d.status})` });
  db.prepare("UPDATE deliverable_drafts SET title = ?, body = ?, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?").run(req.body.title ?? d.title, req.body.body ?? d.body, req.user.id, d.id);
  res.json(row(db.prepare(`${SELECT} WHERE d.id = ?`).get(d.id)));
});

r.post('/:id/discard', staffOnly, (req, res) => {
  const { d } = loadDraft(req, res); if (!d) return;
  if (!['ready', 'failed'].includes(d.status)) return res.status(409).json({ error: 'Only unsent drafts can be discarded' });
  db.prepare("UPDATE deliverable_drafts SET status = 'discarded', updated_at = datetime('now') WHERE id = ?").run(d.id);
  res.json({ ok: true });
});

// A person confirms they reviewed it; it goes to the client through the normal approval flow.
r.post('/:id/send', staffOnly, body(z.object({ reviewed: z.literal(true, { message: 'Confirm you have reviewed and checked this deliverable' }), note: z.string().trim().max(2000).optional().default('') })), (req, res) => {
  const { d, o } = loadDraft(req, res); if (!d) return;
  if (d.status !== 'ready') return res.status(409).json({ error: `This draft is ${d.status}` });
  const open = d.body.match(UNRESOLVED) || (d.kind === 'site' && filesOf(d.id, true).map((f) => f.content.match(UNRESOLVED)).find(Boolean));
  if (open) return res.status(409).json({ error: `Resolve every [VERIFY] and [CLIENT INPUT] marker before sending (first one: “${open[0].slice(0, 80)}”).`, code: 'unresolved_markers' });
  if (o.status === 'pending') return res.status(409).json({ error: 'Work starts once the deposit is paid' });
  const m = row(db.prepare('SELECT * FROM milestones WHERE id = ?').get(d.milestone_id));
  if (m.status === 'done') return res.status(409).json({ error: 'This milestone is already done' });
  db.prepare("UPDATE deliverable_drafts SET status = 'sent', reviewed_by = ?, sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.user.id, d.id);
  P.submitMilestone(m, { url: `${canonicalUrl()}/portal/orders/${o.id}/deliverables/${d.id}`, note: req.body.note || (d.kind === 'site' ? `Your clickable prototype is ready — open it in your portal and click through the pages.` : `${d.title} is ready for you to read in your portal.`) }, req.user);
  logEvent('delivery.sent', `${o.reference}: “${d.title}” reviewed by ${req.user.name} and sent to the client`, { actor: req.user.id, ref: o.reference });
  res.json(row(db.prepare(`${SELECT} WHERE d.id = ?`).get(d.id)));
});

export default r;
