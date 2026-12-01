// Phase 3 approved actions on an engagement: scheduled social posts, ad changes awaiting the client's
// approval, and website go-live. Nothing here happens without staff review AND client approval.
import { useState } from 'react';
import { api } from '../api.js';
import { useFetch } from '../useFetch.js';
import { dateTime } from '../format.js';
import { ErrorBox } from './ui.jsx';

const sast = (utc) => new Date(`${utc.replace(' ', 'T')}Z`).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const POST_STATUS = { proposed: 'Awaiting client approval', approved: 'Approved — ready to schedule', scheduled: 'Scheduled', published: 'Published', failed: 'Failed' };
const CHANGE = (c) => (c.action === 'pause' ? `Pause “${c.campaign_name}”` : c.action === 'resume' ? `Resume “${c.campaign_name}”` : `Set “${c.campaign_name}” to R${c.daily_budget_rand}/day (now R${c.previous_daily_budget_rand ?? '—'})`);

export default function ActionsPanel({ order, isStaff }) {
  const { data, error, reload, setData } = useFetch(`/actions/orders/${order.id}`);
  const { data: drafts } = useFetch(isStaff ? `/drafts/orders/${order.id}` : null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState('');
  if (error || !data) return null;
  const sites = (drafts?.drafts || []).filter((d) => d.kind === 'site' && d.status === 'sent');
  if (!data.posts.length && !data.ad_changes.length && !data.deploys.length && !sites.length) return null;
  const run = async (label, fn) => { setBusy(label); setErr(null); try { const r = await fn(); if (r?.posts) setData(r); else reload(); } catch (e) { setErr(e); } finally { setBusy(''); } };
  const approved = data.posts.filter((p) => p.status === 'approved').length;
  const pendingChanges = data.ad_changes.filter((c) => c.status === 'proposed');

  return (
    <section className="card actions-panel" aria-labelledby="actions-h">
      <h2 id="actions-h">🚀 {isStaff ? 'Approved actions' : 'Going live'}</h2>
      <ErrorBox error={err} />

      {!isStaff && pendingChanges.length > 0 && (
        <div className="actions-block actions-block--attention">
          <h3>Ad changes that need your approval</h3>
          <p className="small muted">These change how your ad money is spent. Nothing changes until you approve each one, and never above the monthly cap you agreed with us.</p>
          {pendingChanges.map((c) => (
            <div key={c.id} className="action-row">
              <div><strong>{CHANGE(c)}</strong><small>{c.reason}</small></div>
              <div className="form__actions">
                <button className="btn btn--primary btn--sm" disabled={Boolean(busy)} onClick={() => run(`a${c.id}`, () => api(`/actions/orders/${order.id}/ad-changes/${c.id}/decide`, { method: 'POST', body: { approve: true } }))}>Approve</button>
                <button className="btn btn--ghost btn--sm" disabled={Boolean(busy)} onClick={() => run(`d${c.id}`, () => api(`/actions/orders/${order.id}/ad-changes/${c.id}/decide`, { method: 'POST', body: { approve: false } }))}>Decline</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {data.posts.length > 0 && (
        <div className="actions-block">
          <h3>Social posts — Facebook</h3>
          {isStaff && <div className="form__actions">
            <button className="btn btn--primary btn--sm" disabled={!approved || Boolean(busy) || !data.ready?.facebook} onClick={() => run('sched', () => api(`/actions/orders/${order.id}/posts/schedule`, { method: 'POST' }))}>Schedule {approved} approved post{approved === 1 ? '' : 's'}</button>
            <span className="muted small">{data.ready?.facebook ? 'They publish automatically at their planned times. Cancel any before then.' : 'Add META_ACCESS_TOKEN to publish.'}</span>
          </div>}
          {!isStaff && <p className="small muted">Approving the content deliverable approves these posts; we then schedule them on your Page.</p>}
          <table className="table table--compact"><tbody>{data.posts.map((p) => (
            <tr key={p.id}><td className="nowrap">{sast(p.publish_at)}</td><td>{p.text.slice(0, 160)}{p.text.length > 160 ? '…' : ''}{p.link && <small className="muted"> → {p.link}</small>}{p.error && <small className="text-error">{p.error}</small>}</td>
              <td className="nowrap"><span className={`status status--${p.status === 'published' ? 'paid' : p.status === 'failed' ? 'cancelled' : 'pending'}`}>{POST_STATUS[p.status] || p.status}</span>
                {isStaff && ['proposed', 'approved', 'scheduled'].includes(p.status) && <button className="btn--link small" onClick={() => run(`c${p.id}`, () => api(`/actions/orders/${order.id}/posts/${p.id}/cancel`, { method: 'POST' }))}>Cancel</button>}</td></tr>
          ))}</tbody></table>
        </div>
      )}

      {isStaff && data.ad_changes.length > 0 && (
        <div className="actions-block">
          <h3>Ad changes</h3>
          <p className="small muted">Each change is approved by the client in their portal and applied immediately, within the agreed monthly cap. {data.ready?.ads ? '' : 'Ad changes are switched off (set META_ADS_WRITE=on).'}</p>
          <ul className="small">{data.ad_changes.map((c) => <li key={c.id}><strong>{CHANGE(c)}</strong> — {c.status}{c.error && <span className="text-error"> ({c.error})</span>}</li>)}</ul>
        </div>
      )}

      {(sites.length > 0 || data.deploys.length > 0) && (
        <div className="actions-block">
          <h3>Website</h3>
          {data.deploys.filter((d) => d.status === 'live').slice(0, 1).map((d) => <p key={d.id}>🟢 Live at <a href={d.url} target="_blank" rel="noreferrer">{d.url}</a> <span className="muted small">· deployed {dateTime(`${d.created_at}Z`)}</span></p>)}
          {isStaff && sites.map((d) => (
            <div key={d.id} className="form__actions">
              <span>{d.title}</span>
              <button className="btn btn--primary btn--sm" disabled={Boolean(busy) || !data.ready?.netlify || d.milestone_status !== 'done'} title={d.milestone_status !== 'done' ? 'Waiting for the client to approve the prototype' : ''}
                onClick={() => window.confirm('Deploy this approved prototype live on Netlify?') && run(`dep${d.id}`, () => api(`/actions/drafts/${d.id}/deploy`, { method: 'POST' }))}>{busy === `dep${d.id}` ? 'Deploying…' : 'Deploy live'}</button>
              {!data.ready?.netlify && <span className="muted small">Add NETLIFY_TOKEN to deploy.</span>}
              {d.milestone_status !== 'done' && <span className="muted small">Waiting for client approval</span>}
            </div>
          ))}
          {isStaff && data.deploys.some((d) => d.status === 'failed') && <p className="text-error small">Last deploy failed: {data.deploys.find((d) => d.status === 'failed').error}</p>}
        </div>
      )}
    </section>
  );
}
