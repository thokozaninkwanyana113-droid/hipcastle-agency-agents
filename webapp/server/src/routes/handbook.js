// Command Centre → Specialist Handbook: house standards, SA reference, deliverable specs and the
// team's lessons — everything the specialist agents are briefed with.
import { Router } from 'express';
import { db, row, rows } from '../db.js';
import { body, id, z } from '../validate.js';
import { authenticate, requireRole } from '../auth.js';
import { logEvent } from '../events.js';
import { DEFAULT_HOUSE, DEFAULT_SA_REFERENCE, houseStandards, saReference, saveHandbook, SPECS } from '../delivery/handbook.js';
import { DRAFT_SERVICES } from '../delivery/drafts.js';

const r = Router();
r.use(authenticate, requireRole('admin', 'staff'));

r.get('/', (_req, res) => {
  res.json({
    house: houseStandards(), house_is_default: houseStandards() === DEFAULT_HOUSE,
    sa: saReference(), sa_is_default: saReference() === DEFAULT_SA_REFERENCE,
    specs: Object.entries(SPECS).map(([type, s]) => ({ type, ...s })),
    services: DRAFT_SERVICES,
    lessons: rows(db.prepare("SELECT l.*, u.name AS created_by_name FROM specialist_lessons l LEFT JOIN users u ON u.id = l.created_by WHERE l.status <> 'archived' ORDER BY CASE l.status WHEN 'proposed' THEN 0 ELSE 1 END, l.id DESC LIMIT 300").all()),
  });
});

r.put('/texts', requireRole('admin'), body(z.object({ house: z.string().max(20000).optional(), sa: z.string().max(20000).optional(), reset: z.enum(['house', 'sa']).optional() })), (req, res) => {
  const b = req.body;
  if (b.reset === 'house') saveHandbook({ house: '' });
  else if (b.reset === 'sa') saveHandbook({ sa: '' });
  else saveHandbook({ house: b.house, sa: b.sa });
  logEvent('handbook.updated', `${req.user.name} updated the Specialist Handbook${b.reset ? ` (reset ${b.reset})` : ''}`, { actor: req.user.id });
  res.json({ house: houseStandards(), sa: saReference() });
});

const lessonBody = z.object({
  lesson: z.string().trim().min(10, 'Write the lesson as general guidance (at least 10 characters)').max(1000).optional(),
  service_slug: z.string().max(40).nullable().optional(),
  spec_type: z.string().max(40).nullable().optional(),
  status: z.enum(['proposed', 'active', 'archived']).optional(),
});
const check = (b) => {
  if (b.service_slug && !DRAFT_SERVICES.includes(b.service_slug)) return 'Unknown service';
  if (b.spec_type && !SPECS[b.spec_type]) return 'Unknown deliverable type';
  return null;
};
r.post('/lessons', body(lessonBody.extend({ lesson: z.string().trim().min(10).max(1000) })), (req, res) => {
  const err = check(req.body); if (err) return res.status(400).json({ error: err });
  const l = row(db.prepare("INSERT INTO specialist_lessons (service_slug, spec_type, lesson, source, status, created_by) VALUES (?, ?, ?, 'staff', 'active', ?) RETURNING *")
    .get(req.body.service_slug || null, req.body.spec_type || null, req.body.lesson, req.user.id));
  logEvent('handbook.lesson', `${req.user.name} added a lesson: ${l.lesson.slice(0, 80)}`, { actor: req.user.id });
  res.status(201).json(l);
});
r.patch('/lessons/:id', body(lessonBody), (req, res) => {
  const l = row(db.prepare('SELECT * FROM specialist_lessons WHERE id = ?').get(id(req.params.id)));
  if (!l) return res.status(404).json({ error: 'Lesson not found' });
  const err = check(req.body); if (err) return res.status(400).json({ error: err });
  const b = req.body;
  const next = row(db.prepare(`UPDATE specialist_lessons SET lesson = ?, service_slug = ?, spec_type = ?, status = ?, created_by = COALESCE(created_by, ?), updated_at = datetime('now') WHERE id = ? RETURNING *`)
    .get(b.lesson ?? l.lesson, b.service_slug !== undefined ? b.service_slug || null : l.service_slug, b.spec_type !== undefined ? b.spec_type || null : l.spec_type, b.status ?? l.status, req.user.id, l.id));
  if (b.status && b.status !== l.status) logEvent('handbook.lesson', `${req.user.name} ${b.status === 'active' ? 'approved' : b.status} a lesson: ${next.lesson.slice(0, 80)}`, { actor: req.user.id });
  res.json(next);
});

export default r;
