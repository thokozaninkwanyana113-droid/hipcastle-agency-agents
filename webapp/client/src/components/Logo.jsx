import { Link } from 'react-router-dom';

// Rendered widths (see .logo img heights in styles.css; the logo is 1.55:1).
const SIZES = { md: '(max-width: 860px) 96px, 121px', lg: '(max-width: 860px) 118px, 131px' };

/** The Hipcastle Agency logo (transparent; works on light and dark backgrounds). */
export default function Logo({ light = false, size = 'md' }) {
  return (
    <Link to="/" className={`logo logo--${size} ${light ? 'logo--light' : ''}`} aria-label="Hipcastle Agency — home">
      {/* Width descriptors + sizes: phones (DPR 2–3) get the 298px file (~20 KB), not the 653px original (44 KB). */}
      <picture>
        <source type="image/webp" sizes={SIZES[size] || SIZES.md}
          srcSet="/brand/hipcastle-logo-128.webp 199w, /brand/hipcastle-logo-192.webp 298w, /brand/hipcastle-logo.webp 653w" />
        <img src="/brand/hipcastle-logo-128.png" sizes={SIZES[size] || SIZES.md}
          srcSet="/brand/hipcastle-logo-128.png 199w, /brand/hipcastle-logo-192.png 298w, /brand/hipcastle-logo.png 653w"
          width="99" height="64" alt="Hipcastle Agency" decoding="async" />
      </picture>
    </Link>
  );
}

/** The icon mark (C-ring + H) for small spaces: favicon, app icons, avatars. */
export const LogoMark = ({ size = 32, className = '' }) => (
  <img src="/favicon.svg" width={size} height={size} alt="" aria-hidden="true" className={`logo-mark ${className}`} />
);
