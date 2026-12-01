// Phase 3 approved actions: social publishing, ad changes, website go-live.
import { Router } from 'express';
import { db, row } from '../db.js';
import { body, id, z } from '../validate.js';
import { authenticate, isStaff, requireRole } from '../auth.js';
import { actionsFor, cancelPost, decideAdChange, deploySite, scheduleApprovedPosts } from '../delivery/actions.js';

const r = Router();
r.use(authenticate);
const staffOnly = requireRole('admin', 'staff');
const fail = (res, err) => res.status(err.status || 500).json({ error: err.message });
function loadOrder(req, res) {
  const oid = id(req.params.orderId);
  const o = oid && row(db.prepare('SELECT id, reference, user_id, status FROM orders WHERE id = ?').get(oid));
  if (!o || (!isStaff(req.user) && o.user_id !== req.user.id)) { res.status(404).json({ error: 'Engagement not found' }); return null; }
  return o;
}

r.get('/orders/:orderId', (req, res) => { const o = loadOrder(req, res); if (o) res.json(actionsFor(o.id, { staff: isStaff(req.user) })); });

r.post('/orders/:orderId/posts/schedule', staffOnly, (req, res) => {
  const o = loadOrder(req, res); if (!o) return;
  try { const n = scheduleApprovedPosts(o.id, req.user.id); res.json({ scheduled: n, ...actionsFor(o.id, { staff: true }) }); } catch (err) { fail(res, err); }
});
r.post('/orders/:orderId/posts/:postId/cancel', staffOnly, (req, res) => {
  const o = loadOrder(req, res); if (!o) return;
  try { cancelPost(o.id, id(req.params.postId), req.user.id); res.json(actionsFor(o.id, { staff: true })); } catch (err) { fail(res, err); }
});

// Spending the client's money: only the client can approve each change.
r.post('/orders/:orderId/ad-changes/:changeId/decide', body(z.object({ approve: z.boolean() })), async (req, res) => {
  const o = loadOrder(req, res); if (!o) return;
  if (o.user_id !== req.user.id) return res.status(403).json({ error: 'Only the client can approve changes to their ad spend' });
  try { await decideAdChange(o.id, id(req.params.changeId), req.body.approve, req.user); res.json(actionsFor(o.id, { staff: false })); } catch (err) { fail(res, err); }
});

r.post('/drafts/:draftId/deploy', staffOnly, async (req, res) => {
  try { res.status(201).json(await deploySite(id(req.params.draftId), req.user)); } catch (err) { fail(res, err); }
});

export default r;
