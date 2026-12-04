// Command Centre → Specialist Handbook: what every specialist agent is briefed with — house
// standards, SA business reference, deliverable specs — and the team's lessons (memory).
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useFetch } from '../../useFetch.js';
import Markdown from '../../components/Markdown.jsx';
import { ErrorBox, Loader } from '../../components/ui.jsx';
import { PanelHead, StatusFilter } from './shared.jsx';

function TextCard({ title, value, isDefault, field, canEdit, onSaved }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(value);
  const [err, setErr] = useState(null);
  const save = async (body) => { setErr(null); try { await api('/admin/handbook/texts', { method: 'PUT', body }); setEdit(false); onSaved(); } catch (e) { setErr(e); } };
  return (
    <section className="card">
      <div className="handbook-head"><h3>{title} {isDefault && <small className="muted">(built-in)</small>}</h3>
        {canEdit && !edit && <button className="btn btn--ghost btn--sm" onClick={() => { setText(value); setEdit(true); }}>Edit</button>}</div>
      <ErrorBox error={err} />
      {edit ? (
        <>
          <textarea className="input draft-editor__text" rows={20} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="form__actions">
            <button className="btn btn--primary btn--sm" onClick={() => save({ [field]: text })}>Save</button>
            <button className="btn btn--ghost btn--sm" onClick={() => setEdit(false)}>Cancel</button>
            {!isDefault && <button className="btn--link small" onClick={() => window.confirm('Restore the built-in version?') && save({ reset: field })}>Restore built-in</button>}
          </div>
        </>
      ) : <details><summary className="small">Show</summary><div className="markdown-box"><Markdown source={value} /></div></details>}
    </section>
  );
}

function Lessons({ data, reload }) {
  const [filter, setFilter] = useState('proposed');
  const [form, setForm] = useState({ lesson: '', service_slug: '', spec_type: '' });
  const [editing, setEditing] = useState({});
  const [err, setErr] = useState(null);
  const act = async (fn) => { setErr(null); try { await fn(); reload(); } catch (e) { setErr(e); } };
  const shown = data.lessons.filter((l) => !filter || l.status === filter);
  const label = (l) => `${l.service_slug || 'all services'} · ${data.specs.find((s) => s.type === l.spec_type)?.name || 'all deliverables'}`;
  return (
    <section className="card">
      <h3>Lessons — the team’s memory</h3>
      <p className="muted small">Approved lessons are given to the specialists on every matching deliverable. When a client asks for changes, their feedback is proposed here: rewrite it as general guidance, then approve it.</p>
      <ErrorBox error={err} />
      <StatusFilter value={filter} onChange={setFilter} options={['proposed', 'active']} label="Lessons" />
      <ul className="lesson-list">{shown.map((l) => (
        <li key={l.id}>
          {editing[l.id] !== undefined
            ? <textarea className="input" rows={2} value={editing[l.id]} onChange={(e) => setEditing({ ...editing, [l.id]: e.target.value })} />
            : <p>{l.lesson}</p>}
          <small className="muted">{label(l)} · {l.source === 'client_feedback' ? 'from client feedback' : 'added by the team'}</small>
          <div className="form__actions">
            {editing[l.id] !== undefined
              ? <button className="btn btn--ghost btn--sm" onClick={() => act(async () => { await api(`/admin/handbook/lessons/${l.id}`, { method: 'PATCH', body: { lesson: editing[l.id] } }); setEditing({ ...editing, [l.id]: undefined }); })}>Save</button>
              : <button className="btn--link small" onClick={() => setEditing({ ...editing, [l.id]: l.lesson })}>Edit</button>}
            {l.status === 'proposed' && <button className="btn btn--primary btn--sm" onClick={() => act(() => api(`/admin/handbook/lessons/${l.id}`, { method: 'PATCH', body: { lesson: editing[l.id] ?? l.lesson, status: 'active' } }))}>Approve</button>}
            <button className="btn--link small" onClick={() => act(() => api(`/admin/handbook/lessons/${l.id}`, { method: 'PATCH', body: { status: 'archived' } }))}>Archive</button>
          </div>
        </li>
      ))}</ul>
      {!shown.length && <p className="empty">Nothing here.</p>}
      <h4>Add a lesson</h4>
      <div className="form">
        <textarea className="input" rows={2} placeholder="e.g. Always compare the client with two named local competitors." value={form.lesson} onChange={(e) => setForm({ ...form, lesson: e.target.value })} />
        <div className="form__actions">
          <select className="input input--sm" value={form.service_slug} onChange={(e) => setForm({ ...form, service_slug: e.target.value })}><option value="">All services</option>{data.services.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <select className="input input--sm" value={form.spec_type} onChange={(e) => setForm({ ...form, spec_type: e.target.value })}><option value="">All deliverables</option>{data.specs.map((s) => <option key={s.type} value={s.type}>{s.name}</option>)}</select>
          <button className="btn btn--primary btn--sm" disabled={form.lesson.trim().length < 10} onClick={() => act(async () => { await api('/admin/handbook/lessons', { method: 'POST', body: form }); setForm({ lesson: '', service_slug: '', spec_type: '' }); })}>Add lesson</button>
        </div>
      </div>
    </section>
  );
}

export default function Handbook() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useFetch('/admin/handbook');
  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox error={error} />;
  const proposed = data.lessons.filter((l) => l.status === 'proposed').length;
  return (
    <>
      <PanelHead title="Specialist Handbook" sub="Everything the specialist agents are briefed with on every deliverable: our house standards, South African business reference, the spec for each deliverable type, the client’s dossier (brand kit, history, feedback — assembled automatically) and the lessons the team has approved. Every draft is then self-reviewed against its spec before a person sees it." />
      {proposed > 0 && <div className="alert alert--info">{proposed} lesson{proposed === 1 ? '' : 's'} from client feedback waiting for review below.</div>}
      <Lessons data={data} reload={reload} />
      <TextCard title="House standards" value={data.house} isDefault={data.house_is_default} field="house" canEdit={user.role === 'admin'} onSaved={reload} />
      <TextCard title="South African business reference" value={data.sa} isDefault={data.sa_is_default} field="sa" canEdit={user.role === 'admin'} onSaved={reload} />
      <section className="card">
        <h3>Deliverable specs ({data.specs.length})</h3>
        <p className="muted small">Each deliverable milestone maps to one of these. Specialists must include everything listed; the self-review checks it.</p>
        <div className="spec-grid">{data.specs.map((s) => (
          <details key={s.type} className="spec-card">
            <summary><strong>{s.name}</strong><small className="muted"> — {s.purpose}</small></summary>
            <p className="small"><strong>Must include</strong></p><ul className="small">{s.must.map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="small"><strong>Definition of done</strong></p><ul className="small">{s.done.map((x) => <li key={x}>{x}</li>)}</ul>
          </details>
        ))}</div>
      </section>
    </>
  );
}
