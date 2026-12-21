import { Link } from 'react-router-dom';
import { date } from '../format.js';

/** headingLevel: 2 where the card sits directly under the page's h1 (blog index), 3 under a section h2. */
export default function PostCard({ post, headingLevel = 3 }) {
  const H = `h${headingLevel}`;
  return (
    <article className="post-card">
      <Link to={`/blog/${post.slug}`} className="post-card__cover" aria-hidden="true" tabIndex={-1}>{post.cover_emoji}</Link>
      <div className="post-card__body">
        <span className="tag">{post.category}</span>
        <H className="post-card__title"><Link to={`/blog/${post.slug}`}>{post.title}</Link></H>
        <p>{post.excerpt}</p>
        <small className="muted"><time dateTime={post.published_at}>{date(post.published_at)}</time> · {post.reading_minutes} min read</small>
      </div>
    </article>
  );
}
