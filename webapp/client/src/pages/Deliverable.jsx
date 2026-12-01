// A deliverable sent to the client: readable, printable (Save as PDF) and downloadable.
import { Link, useParams } from 'react-router-dom';
import Seo from '../components/Seo.jsx';
import Markdown from '../components/Markdown.jsx';
import { ErrorBox, Loader } from '../components/ui.jsx';
import { useFetch } from '../useFetch.js';
import { useAuth } from '../context/AuthContext.jsx';
import { date } from '../format.js';

export default function Deliverable() {
  const { id, draftId } = useParams();
  const { isStaff } = useAuth();
  const { data: d, error, loading } = useFetch(`/drafts/${draftId}`);
  if (loading && !d) return <Loader />;
  if (error) return <section className="section"><div className="container narrow"><ErrorBox error={error} /></div></section>;
  const download = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([d.body], { type: 'text/markdown' })), download: `${d.title.replace(/[^\w-]+/g, '-').toLowerCase()}.md` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <section className="section deliverable-page">
      <Seo title={d.title} noindex />
      <div className="container narrow">
        <nav className="breadcrumb no-print"><Link to={`/portal/orders/${id}`}>Engagement</Link> / <span>{d.milestone_title}</span></nav>
        <div className="form__actions no-print">
          <button className="btn btn--primary btn--sm" onClick={() => window.print()}>Print / save as PDF</button>
          <button className="btn btn--ghost btn--sm" onClick={download}>Download (.md)</button>
          {!isStaff && <Link className="btn btn--ghost btn--sm" to={`/portal/orders/${id}#delivery-h`}>Approve or request changes</Link>}
        </div>
        <article className="card deliverable"><Markdown source={d.body} />
          {d.sources?.length > 0 && (<><h2>Sources</h2><ol className="small">{d.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ol></>)}
          <p className="deliverable__credit small">Prepared by Hipcastle Agency{d.sent_at ? ` · ${date(d.sent_at)}` : ''}. Researched and drafted with AI assistance{d.agent_name ? ` (${d.agent_name})` : ''}, then reviewed{d.reviewer_name ? ` and approved by ${d.reviewer_name}` : ''}.</p>
        </article>
      </div>
    </section>
  );
}
