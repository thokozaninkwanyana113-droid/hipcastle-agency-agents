# Hipcastle Agency — Publication Readiness & Launch Checklist (1 December 2026)

## Verdict: not ready to publish yet. The code is ready; the setup isn't.

- **The software is ready:**
  - 128 automated tests pass
  - all 84 service packages run end to end
  - 194 public pages load with no errors
  - security is audited
  - two-step sign-in is enforced
- **What's left is configuration on your side,** plus one code release (the billing fix).

| Live check (1 Dec) | Status |
|---|---|
| Site and health check (hipcastle.fly.dev) | ✅ Up 40+ hours, healthy |
| Domain www.hipcastle.agency | ❌ GoDaddy parking page (A records 15.197.148.33 / 3.33.130.190) |
| Mailbox (MX) and SPF for hipcastle.agency | ❌ None |
| Payments | ⚠️ PayFast in **test** mode; Ozow not set up |
| AI (assistant, Operator, design, drafting) | ⚠️ Off: the assistant runs in FAQ mode (no `ANTHROPIC_API_KEY`) |
| Bot protection (Turnstile) | ⚠️ Off |
| Booking link | ⚠️ Not set |
| Latest code (billing fix and AI drafting) | ⚠️ On branch `delivery-audit-fixes`, **not deployed** |

**How to add a secret:** GitHub → repository → Settings → Secrets and variables → Actions → **Secrets** (or **Variables** where marked "var"). Then run the "Deploy Hipcastle to Fly.io" workflow; it copies them to the server. Never paste keys into chat or into the app.

## A. Blockers: must be done before publishing

| # | Item | Where | Secrets / settings | Check |
|---|---|---|---|---|
| A1 | **Deploy the billing fix.** Without it, 11 packages bill only 50%. | Ask me: "create the pull request, merge it and deploy" | none | Done when the PR is merged and deployed |
| A2 | **Point the domain at the app** | GoDaddy → DNS: delete the two parking A records and the `www` CNAME → `@`. Add `A @ 66.241.125.170`, `AAAA @ 2a09:8280:1::211:b2a:0` and `CNAME www hipcastle.fly.dev` | none | www.hipcastle.agency shows the Hipcastle site with a padlock |
| A3 | **Mailboxes for hello@ and accounts@** | Microsoft 365 Business Basic: 1 licence per person. `hello@` and `accounts@` as free shared mailboxes. Add the MX, autodiscover and SPF records (`v=spf1 include:spf.protection.outlook.com …`) and turn on DKIM, as the M365 admin centre lists | none (DNS only) | An email sent to hello@ arrives |
| A4 | **Sending the system's emails** | A transactional email service (Brevo, Postmark or Amazon SES). Verify the domain, and add its SPF include and DKIM records at GoDaddy | `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` (e.g. `Hipcastle Agency <hello@hipcastle.agency>`) | Command Centre → Emails → Send test lands in the inbox, not spam |
| A5 | **Real payments** (only if you take orders online at launch) | PayFast dashboard → Settings → Developer: merchant ID, key and a passphrase you set | `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, plus the **var** `PAYMENTS_MODE=live` | A R5 test product paid by card shows as paid in the portal |
| A6 | **Off-site backups** | Cloudflare R2 (free tier) or AWS S3 Cape Town (af-south-1): create a bucket and an access key limited to it | `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`; **var** `BACKUP_S3_ENDPOINT` (R2: `https://<account>.r2.cloudflarestorage.com`) and **var** `BACKUP_S3_REGION` (`auto` for R2, `af-south-1` for AWS) | Command Centre → System → run "Database backup" → it says *uploaded* |
| A7 | **Your admin account is secured** | Sign in, set up two-step sign-in and save the recovery codes. Create a **second admin** with its own two-step sign-in | none | Both admins can sign in with a code |

## B. Strongly recommended at launch

| # | Item | Where | Secrets / settings | Unlocks |
|---|---|---|---|---|
| B1 | **Claude (AI)** | console.anthropic.com → API key; **set a monthly spend limit** | `ANTHROPIC_API_KEY` | The AI assistant, Operator AI mode, design-concept directions and AI-drafted deliverables |
| B2 | **Bot protection** | Cloudflare → Turnstile (free) → add www.hipcastle.agency and hipcastle.fly.dev | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Stops spam enquiries, sign-ups and chat abuse |
| B3 | **PageSpeed** | Google Cloud → enable "PageSpeed Insights API" → create an API key restricted to it | `PAGESPEED_API_KEY` | Speed and SEO scores in client reports (keyless requests fail) |
| B4 | **Booking link** | Cal.com, Calendly or Microsoft Bookings (included with M365) | Command Centre → Integrations → Settings (not a secret) | "Book a free call" in emails and on the site |
| B5 | **Alerts to chat** (optional) | A Slack, Teams or Discord incoming webhook | `ALERT_WEBHOOK_URL` | Downtime and error alerts in chat, as well as email |
| B6 | **Larger disk** | `fly volumes extend <volume-id> -s 3 --app hipcastle` (about R15/month) | none | Headroom for backups and design files |
| B7 | **Business details** | Command Centre → Settings: phone (currently the placeholder +27 10 000 0000); street address, company registration and VAT numbers (all empty); check that the 6 social profile links point to accounts that exist | none (Settings) | Correct details on invoices, the site and search engines |

## C. Integrations: add when clients need them

| Integration | For | Secrets | Where to get it |
|---|---|---|---|
| **Ozow** (instant EFT) | Payments | `OZOW_SITE_CODE`, `OZOW_PRIVATE_KEY`, `OZOW_API_KEY` | Ozow merchant dashboard |
| **Xero** | Accounting sync | `XERO_CLIENT_ID`, `XERO_CLIENT_SECRET` | developer.xero.com → Web app, redirect URI shown on the Integrations page. Then press "Connect Xero" |
| **Google Search Console + GA4** | SEO and marketing reports | `GOOGLE_SERVICE_ACCOUNT_JSON` (paste the whole key file) | Google Cloud → enable the Search Console and Analytics Data APIs → create a service account → JSON key. Clients add its email to their properties |
| **GitHub** | Engineering progress reports | `GITHUB_REPORTS_TOKEN` (GitHub doesn't allow secret names that start with `GITHUB_`; the app receives it as `GITHUB_TOKEN`) | GitHub → Developer settings → fine-grained token, read-only |
| **Meta ads** | Paid advertising reports (read-only) | `META_ACCESS_TOKEN` | Meta Business Suite → System users → token with `ads_read` |
| **WhatsApp Business** | Approval, invoice and support messages on WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp Manager. Also create and get approval for 3 templates (wording in README) |
| **Microsoft 365 inbox** | Logging client replies against their records | `M365_TENANT_ID`, `M365_CLIENT_ID`, `M365_CLIENT_SECRET`, `M365_MAILBOX` | Entra → App registration → Mail.Read (application) + admin consent; limit it to one mailbox |
| **Recraft** | AI logo concepts | `RECRAFT_API_TOKEN` | recraft.ai → API (prepaid credits) |
| **Figma** | Design file import | `FIGMA_TOKEN` | Figma → Settings → Security → personal access token (read-only) |
| **Netlify** | Website go-live for approved prototypes | `NETLIFY_TOKEN` | app.netlify.com → User settings → Applications → Personal access tokens |
| **Facebook Page publishing and Meta ad changes** | Approved posts and client-approved ad changes | `META_ACCESS_TOKEN` (add `pages_manage_posts`, `pages_read_engagement`, `ads_management`); **var** `META_ADS_WRITE=on` to allow ad changes | Meta Business Suite → System users. Set each client's Page ID and monthly ad cap on the engagement |
| Website monitoring, eTenders | Care plans; tenders | none | Built in, already working |

**Already set or automatic:**
- `FLY_API_TOKEN` and `ADMIN_PASSWORD` (GitHub secrets)
- `JWT_SECRET` (generated on the first deploy)
- `SITE_URL`, `DATABASE_PATH` and `TRUST_PROXY` (in `fly.toml`)

**Optional tuning (vars):**
- `CHATBOT_MODEL` and `CHATBOT_EFFORT`
- `DELIVERY_*`, `OPERATOR_*` and `DESIGN_*` (models, limits)
- `META_GRAPH_VERSION` and `WHATSAPP_TEMPLATE_LANG`

## D. Non-technical items before publishing

- **Legal:** have an attorney review the service agreement template, terms and privacy (POPIA) pages. Register your **Information Officer** with the Information Regulator.
- **Content:** replace placeholder details (B7). Make sure every claim on the site is true. Add real case studies or testimonials as you get them.
- **Tax:** confirm your VAT status and number with your accountant before invoices go out (`vat_registered` in Settings).
- **Operations:** decide your weekly capacity. The system will accept every order, so plan how many projects your team can start each week.

## Launch order (about 1–2 days, mostly waiting for DNS and approvals)

1. **A1** deploy the billing fix.
2. **A2–A4** fix DNS, set up mail and sending email, then test.
3. **A6–A7** backups and admin security.
4. **B1–B4, B7** AI key, bot protection, PageSpeed, booking link, business details.
5. **A5** PayFast live, then one real R5 transaction.
6. **Publish:** announce the site, submit `https://www.hipcastle.agency/sitemap.xml` in Google Search Console.
7. Add the section C integrations as each client needs them.
