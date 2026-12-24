# Hipcastle Agency — External Tool Audit (21 December 2026)

This audit used independent third-party tools, on the source code and on the live site at https://www.hipcastle.agency.

## Tools and results

| Tool (vendor) | What it checks | Before | After fixes (branch `external-audit-fixes`) |
|---|---|---|---|
| **Semgrep** (Semgrep Inc.): OWASP Top 10, Node.js, React, secrets, JavaScript rule packs | Source code security | 4 findings: 1 real (AES-GCM tag length not pinned), 3 false positives | 1 fixed; 3 false positives remain (explained below) |
| **OSV-Scanner** (Google) | Known vulnerabilities in 212 dependencies | 0 | 0 |
| **npm audit** | Dependency advisories | 0 | 0 |
| **Mozilla HTTP Observatory** | Live security headers | **A+ (130/100, 12/12 tests)** | — |
| **SSL Labs** (Qualys) | Live TLS/HTTPS | **A+ on IPv4 and IPv6** | — |
| **Lighthouse 12** (Google), 6 pages × mobile and desktop | Performance, accessibility, best practices, SEO | Accessibility 98–100, best practices 100, SEO 92–100, **performance 54–95**, **layout shift up to 0.99** | **Accessibility, best practices and SEO 100 on all runs; performance 88–100; layout shift ≤ 0.07** |
| **axe-core** (Deque), 9 pages × 2 viewports, WCAG 2.2 AA | Accessibility | 3 issues (1 serious) | **0** |
| **html-validate**, 6 rendered pages | HTML correctness | 113 (mostly style) | Field types fixed; button `type` hygiene remains |
| **linkinator**, whole site, 606 links | Broken links | 0 internal; **YouTube profile 404 on all 192 pages**; Instagram rate-limited | Needs a settings change (below) |
| **PageSpeed Insights API** (Google) | Lighthouse run from Google's servers | Unavailable: the shared keyless quota is used up | Use a `PAGESPEED_API_KEY` |
| **W3C Nu validator** | HTML validity | Service down (503/502) during the audit | html-validate used instead |

## Shortcomings found and fixed

1. **Severe layout shift (Core Web Vital, affects Google ranking).** CLS reached 0.75–0.99 on the service, help, blog and contact pages; good is ≤ 0.1. Two causes, confirmed with the browser's layout-shift records:
   - **The footer jumped.** While a page loaded, `<main>` was short, so the tall footer appeared on screen and was then pushed away. *Fix:* `<main>` always fills the first screen.
   - **The announcement bar arrived late.** It appeared only after `/api/site` loaded and pushed the page down 36 px. *Fix:* the server embeds the public settings in every page as an inert JSON block (`<script type="application/json" id="hc-site">`, which is allowed by the strict security policy, with `<` escaped), so the header renders correctly on first paint.
   - **Result:** CLS is 0.000 on the worst pages.
2. **Render-blocking third-party fonts (about 0.8 s).** Google Fonts CSS blocked rendering on every page, and it sent every visitor's IP address to Google. *Fix:* Inter and Fraunces are self-hosted (Latin subset, `font-display: swap`). That's faster, and better for POPIA.
3. **Oversized logo for phones (~44 KB instead of ~20 KB).** The `srcset` used density labels that sent phones the 653 px original. *Fix:* width descriptors and `sizes` that match the rendered size.
4. **Short cache for brand assets (1 hour).** *Fix:* the logo, icons and favicon are cached for 30 days. Rename the file to roll out a new logo.
5. **Accessibility (axe and Lighthouse):**
   - **Serious:** scrollable comparison and Markdown tables weren't keyboard-reachable on mobile. They're now focusable labelled regions.
   - The blog index skipped a heading level (h1 → h3). Cards there are now h2, and stay h3 elsewhere.
   - The floating WhatsApp button sat outside every landmark. It's now in a labelled `<aside>`.
   - The chat icon had both `alt=""` and `aria-hidden`, a conflicting role. `aria-hidden` is removed.
   - Two contact form fields had no `type`. Added.
6. **Crypto hardening (Semgrep `gcm-no-tag-length`).** Sealed integration secrets now pin a 16-byte AES-GCM tag and reject truncated or tampered tags. A test covers it.

Tests: 143/143 pass, including 2 new regression tests (payload escaping, GCM tag).

## Shortcomings that need you

| # | Issue | Action |
|---|---|---|
| 1 | **YouTube link is broken** (`youtube.com/@hipcastleagency` returns 404) on every page | Command Centre → Settings → Social: delete the YouTube URL, or create the channel. Then check Instagram, Facebook, LinkedIn, X and TikTok by hand: each must point to a real profile. |
| 2 | **Google's PageSpeed checks fail without a key** (the shared quota is exhausted) | Add `PAGESPEED_API_KEY` (free, from Google Cloud), so client reports and website audits work. |
| 3 | **Email still not set up** (no MX or SPF) | The Microsoft 365 and Brevo steps already provided. |

## Remaining minor items (not fixed, low impact)

- **Semgrep false positives (3):**
  - `detect-non-literal-regexp`: the regex is built only from attribute names fixed in the code.
  - `insecure-object-assign`: fixed fields assigned onto a new `Error`.
  - `express-data-exfiltration`: server-generated SEO data merged into a response.
  
  None takes user input.
- **Buttons without an explicit `type`** (58, html-validate). Many rely on the default "submit" inside forms, so changing them in bulk is risky. Tidy them as each form is touched.
- **The main CSS file is render-blocking** (about 0.3 s, measured locally). This is normal for a single-page app. Inlining critical CSS would remove it; consider it if mobile performance needs to reach 95+.
- **Time to first byte** looked slow from the audit machine (about 1.4 s), because it's far from Johannesburg. South African visitors are close to the Fly `jnb` region. Check with PageSpeed once a key is set, since Google tests from its own locations.
