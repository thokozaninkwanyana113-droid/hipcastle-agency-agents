// Staff: AI-drafted deliverables for an engagement. Each document milestone's specialist agent
// writes a first draft; a person reviews, edits and sends it. Client: the documents sent to them.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../api.js';
import { useFetch } from '../useFetch.js';
import { dateTime } from '../format.js';
import Markdown from './Markdown.jsx';
import { ErrorBox, Field } from './ui.jsx';

const MARKER = /\[(VERIFY|CLIENT INPUT)\b[^\]]*\]/gi;
const STATUS = { generating: ['✍️ Writing…', 'pending'], ready: ['Ready to review', 'in_progress'], failed: ['Failed', 'cancelled'], sent: ['Sent to client', 'paid'] };

const zip = async (draft) => {
  const res = await fetch(`/api/drafts/${draft.id}/zip`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: `${draft.title.replace(/[^\w-]+/g, '-').toLowerCase()}.zip` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Website prototype: live preview, per-file editing, ZIP hand-off. */
function SiteFiles({ draft, onSaved }) {
  const { data, reload } = useFetch(`/drafts/${draft.id}`);
  const [file, setFile] = useState('index.html');
  const [text, setText] = useState(null);
  const [err, setErr] = useState(null);
  const [v, setV] = useState(0);
  if (!data?.files) return null;
  const current = data.files.find((f) => f.path === file) || data.files[0];
  const editable = draft.status === 'ready';
  const save = async () => {
    setErr(null);
    try { await api(`/drafts/${draft.id}/files/${current.path}`, { method: 'PUT', body: { content: text ?? current.content } }); setText(null); setV(v + 1); reload(); onSaved(); } catch (e) { setErr(e); }
  };
  return (
    <div className="site-draft">
      <div className="form__actions">
        <a className="btn btn--ghost btn--sm" href={data.preview_url} target="_blank" rel="noreferrer">Open preview in a new tab</a>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => zip(draft)}>Download ZIP</button>
        <span className="muted small">Static HTML/CSS prototype · {data.files.length} file(s) · scripts are removed for safety</span>
      </div>
      <iframe key={v} title="Prototype preview" className="site-draft__frame" src={`${data.preview_url}`} sandbox="allow-popups" />
      <div className="site-draft__tabs">{data.files.map((f) => <button key={f.path} type="button" className={`chip ${f.path === current.path ? 'chip--active' : ''}`} onClick={() => { setFile(f.path); setText(null); }}>{f.path}</button>)}</div>
      <textarea className="input draft-editor__text" rows={16} value={text ?? current.content} disabled={!editable} onChange={(e) => setText(e.target.value)} />
      <ErrorBox error={err} />
      {editable && text !== null && <button type="button" className="btn btn--ghost btn--sm" onClick={save}>Save {current.path}</button>}
    </div>
  );
}

function Editor({ draft, onSaved, onClose }) {
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body || '');
  const [preview, setPreview] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState(null);
  const markers = [...body.matchAll(MARKER)].map((m) => m[0]);
  const editable = draft.status === 'ready';
  const run = async (label, fn) => { setBusy(label); setErr(null); try { await fn(); onSaved(); } catch (e) { setErr(e); } finally { setBusy(''); } };
  const save = () => api(`/drafts/${draft.id}`, { method: 'PATCH', body: { title, body } });
  return (
    <div className="draft-editor">
      <div className="draft-editor__bar">
        <strong>{draft.agent_emoji} {draft.agent_name} · {draft.milestone_title}</strong>
        <span className="muted small">{draft.output_tokens ? `${draft.output_tokens.toLocaleString('en-ZA')} tokens${draft.searches ? ` · ${draft.searches} web searches` : ''}` : ''}{draft.truncated ? ' · ⚠️ hit the length limit — check the ending' : ''}</span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPreview(!preview)}>{preview ? 'Edit' : 'Preview'}</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Close</button>
      </div>
      {draft.review && (() => { let r; try { r = JSON.parse(draft.review); } catch { return null; }
        const missing = r.checks.filter((c) => !c.met);
        return (
          <div className={`alert ${r.score >= 4 && !missing.length ? 'alert--success' : 'alert--info'} small self-review`}>
            <strong>Self-review against the “{r.spec}” spec: {r.score}/5.</strong> {r.summary}
            {missing.length > 0 && <ul>{missing.map((c) => <li key={c.item}>✗ {c.item}{c.note ? ` — ${c.note}` : ''}</li>)}</ul>}
            {r.risks?.length > 0 && <><strong>Check these:</strong><ul>{r.risks.map((x) => <li key={x}>⚠ {x}</li>)}</ul></>}
          </div>
        ); })()}
      {markers.length > 0 && (
        <div className="alert alert--info small">
          <strong>{markers.length} item(s) to resolve before sending:</strong> replace each marker with checked facts or the client’s information.
          <ul>{[...new Set(markers)].slice(0, 8).map((m) => <li key={m}><code>{m}</code></li>)}</ul>
        </div>
      )}
      {draft.kind === 'site' && <SiteFiles draft={draft} onSaved={onSaved} />}
      {draft.kind === 'site' && <p className="muted small">Design notes for the reviewer and client{markers.length ? '' : ' — placeholders inside the pages also block sending'}:</p>}
      {preview ? <div className="deliverable"><Markdown source={body} /></div> : (
        <>
          <Field label="Title"><input className="input" value={title} disabled={!editable} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Document (Markdown)"><textarea className="input draft-editor__text" rows={22} value={body} disabled={!editable} onChange={(e) => setBody(e.target.value)} /></Field>
        </>
      )}
      {draft.sources?.length > 0 && <details className="small"><summary>{draft.sources.length} source(s) found in research</summary><ol>{draft.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ol></details>}
      <ErrorBox error={err} />
      {editable && (
        <div className="draft-editor__send">
          <div className="form__actions">
            <button type="button" className="btn btn--ghost btn--sm" disabled={Boolean(busy)} onClick={() => run('save', save)}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button>
            <button type="button" className="btn btn--ghost btn--sm text-error" disabled={Boolean(busy)} onClick={() => window.confirm('Discard this draft?') && run('discard', () => api(`/drafts/${draft.id}/discard`, { method: 'POST' }).then(onClose))}>Discard</button>
          </div>
          <Field label="Note to the client (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Here’s your audit — the quick wins on page 2 are where we’d start." /></Field>
          <label className="check"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> I’ve read this in full, checked the facts and figures, and it’s right for this client.</label>
          <button type="button" className="btn btn--primary" disabled={!reviewed || markers.length > 0 || Boolean(busy)}
            onClick={() => run('send', async () => { await save(); await api(`/drafts/${draft.id}/send`, { method: 'POST', body: { reviewed: true, note } }); onClose(); })}>
            {busy === 'send' ? 'Sending…' : 'Send to client for approval'}
          </button>
        </div>
      )}
    </div>
  );
}

function StaffDrafts({ order }) {
  const { data, error, reload } = useFetch(`/drafts/orders/${order.id}`);
  const [open, setOpen] = useState(null);
  const [guide, setGuide] = useState({});
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(0);
  const writing = data?.drafts?.some((d) => d.status === 'generating');
  useEffect(() => { if (!writing) return undefined; const t = setInterval(reload, 4000); return () => clearInterval(t); }, [writing, reload]);
  if (error) return <ErrorBox error={error} />;
  if (!data || !data.milestones.length) return null;
  const latest = (mid) => data.drafts.find((d) => d.milestone_id === mid);
  const generate = async (m) => {
    setBusy(m.id); setErr(null);
    try { await api(`/drafts/orders/${order.id}/milestones/${m.id}/generate`, { method: 'POST', body: { instructions: guide[m.id] || '' } }); setGuide({ ...guide, [m.id]: '' }); reload(); } catch (e) { setErr(e); } finally { setBusy(0); }
  };
  const editing = open && data.drafts.find((d) => d.id === open);
  return (
    <section className="card drafts-panel" aria-labelledby="drafts-h">
      <h2 id="drafts-h">✍️ AI-drafted deliverables</h2>
      <p className="muted small">Each document milestone’s specialist agent writes a complete first draft from the brief, onboarding answers, earlier work and connected reports — auditing the client’s website and researching the web where useful. Design and prototype milestones get a clickable multi-page website prototype. You review and edit; nothing reaches the client until you send it. {data.auto ? 'Drafts start automatically when you start a milestone.' : 'Automatic drafting is off (Settings).'} {data.used}/{data.limit} drafts used.</p>
      {!data.available && <p className="alert alert--info small">Add <code>ANTHROPIC_API_KEY</code> on the server to switch on drafting.</p>}
      <ErrorBox error={err} />
      <table className="table drafts-table">
        <thead><tr><th>Milestone</th><th>Draft</th><th /></tr></thead>
        <tbody>{data.milestones.map((m) => {
          const d = latest(m.id);
          const [label, cls] = d ? STATUS[d.status] || [d.status, 'pending'] : ['—', ''];
          return (
            <tr key={m.id}>
              <td><strong>{m.title}</strong>{m.kind === 'site' && <span className="tag">website prototype</span>}{m.cycle ? <small className="muted"> · month {m.cycle}</small> : null}<small>{m.deliverable}</small>
                {m.client_feedback && m.status === 'changes_requested' && <small className="text-error">Client asked for changes: “{m.client_feedback.slice(0, 140)}”</small>}</td>
              <td>{d ? <><span className={`status status--${cls}`}>{label}</span><small className="muted">{dateTime(d.updated_at + 'Z')}</small>{d.status === 'failed' && <small className="text-error">{d.error}</small>}</> : <span className="muted small">Not drafted</span>}</td>
              <td className="drafts-table__actions">
                {d && ['ready', 'sent'].includes(d.status) && <button className="btn btn--ghost btn--sm" onClick={() => setOpen(d.id)}>{d.status === 'ready' ? 'Review & edit' : 'View'}</button>}
                {data.available && m.status !== 'done' && d?.status !== 'generating' && (
                  <span className="drafts-table__gen">
                    <input className="input input--sm" placeholder={d ? 'What should change? (optional)' : 'Guidance for the agent (optional)'} value={guide[m.id] || ''} onChange={(e) => setGuide({ ...guide, [m.id]: e.target.value })} />
                    <button className="btn btn--primary btn--sm" disabled={busy === m.id} onClick={() => generate(m)}>{d ? (m.status === 'changes_requested' ? 'Revise with feedback' : 'Redraft') : 'Draft it'}</button>
                  </span>
                )}
              </td>
            </tr>
          );
        })}</tbody>
      </table>
      {editing && <Editor key={editing.id + editing.updated_at} draft={editing} onSaved={reload} onClose={() => { setOpen(null); reload(); }} />}
    </section>
  );
}

function ClientDocuments({ order }) {
  const { data } = useFetch(`/drafts/orders/${order.id}`);
  if (!data?.drafts?.length) return null;
  return (
    <section className="card" aria-labelledby="docs-h">
      <h2 id="docs-h">📄 Your documents</h2>
      <ul className="doc-list">{data.drafts.map((d) => <li key={d.id}><Link to={`/portal/orders/${order.id}/deliverables/${d.id}`}>{d.title}</Link> <span className="muted small">· {d.milestone_title} · {dateTime(d.sent_at + 'Z')}</span></li>)}</ul>
    </section>
  );
}

export default function DraftsPanel({ order, isStaff }) {
  return isStaff ? <StaffDrafts order={order} /> : <ClientDocuments order={order} />;
}
