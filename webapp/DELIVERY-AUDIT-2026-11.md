# Hipcastle Agency — Service Delivery Audit (30 November 2026)

**Question:** can the system deliver all of its services effectively, efficiently and without glitches?

**Short answer:**
- **The software can.** After the two fixes below, all 84 packages run from order to final payment without a glitch. It's fast, and it held up under heavy load.
- **The business can't yet, for one reason outside the code:** the domain `hipcastle.agency` still points to a **GoDaddy parking page**. Payment confirmations, every email link and every reply to hello@ go there. That blocks real delivery today. It's a 15-minute DNS change at GoDaddy (§4).

## 1. How it was tested

| Test | What was done |
|---|---|
| Full engagement simulation | One client per package: all **14 services × 3 tiers + 42 care plans = 84 packages** (20 once-off projects, 64 monthly retainers and care plans). Each went through the real API: order → agreement signed → deposit paid → onboarding answered → every milestone worked, submitted and approved → launch → balance invoice paid → feedback; retainers also moved to month 2. In total, 2,502 API calls and 1,236 emails. |
| Published promises | Each package's planned delivery days were compared with the days advertised on the website. |
| Load test | The production build was run with 50 and then 200 simultaneous users. |
| Live site | All **194 public pages** were loaded in a real browser (Chromium), checking status and script errors. |
| Domain and email | Live DNS was checked: web records, mail servers (MX), SPF, DKIM and DMARC. |
| Automated tests | 122 tests (2 new regression tests from this audit). |

## 2. Results

| Area | Result |
|---|---|
| End-to-end delivery | ✅ **84/84 packages** complete correctly after the fixes. Every project ends *completed and fully paid*. Every retainer issues its month-2 invoice. |
| Server errors | ✅ None in 2,502 calls. No failed emails. |
| Speed per engagement | ✅ About 0.18 s of server time for a whole engagement. No request slower than 0.3 s. |
| Load: 50 users | ✅ 685 requests/s, 0 errors, 95% of responses under 105 ms. |
| Load: 200 users | ✅ 1,317 requests/s, 0 errors, 95% of responses under 221 ms. Peak memory about 248 MB of 512 MB. |
| Live pages | ✅ 194/194 pages load with no errors (about 1.5 s full load), **at hipcastle.fly.dev**. |
| Published timelines | ✅ The work phases match the advertised delivery days exactly (e.g. Software Engineering Essential: 5 days onboarding + 9 days work = 14). The plan then adds the free post-launch support period (14 or 30 days). |
| Domain | ❌ **www.hipcastle.agency and hipcastle.agency serve a GoDaddy parking page** (§4). |
| Email | ❌ **No MX** (mail to hello@ can't be delivered), **no SPF**, no Microsoft 365 DKIM, while DMARC is set to *quarantine*. |

## 3. Glitches found and fixed (branch `delivery-audit-fixes`)

**G1 (critical, fixed): clients were billed only 50% on 11 packages.**
- The 50% balance invoice was only triggered by a "launch" (go-live) step.
- Eleven once-off packages end with a review or handover instead of a go-live: Sales Essential, Product Essential and Growth, Project Management Essential, QA Essential and Growth, XR Essential, Research Essential, Specialist Essential, and Strategy Essential and Growth. Those clients would have received the full project after paying only the deposit.
- **Fix:**
  - the balance is now issued at go-live, or at handover when there's no go-live step
  - a safety net on project completion
  - an hourly repair sweep that invoices any project delivered before the fix
- **Proof:** a regression test checks that every once-off package is billed in full. It fails on the old code and passes now.

**G2 (medium, fixed): work could be ticked off on unpaid orders.**
- Staff could mark milestones "complete" before the deposit was paid; submitting work already refused this.
- **Fix:** both are now refused, except for onboarding steps.

## 4. What blocks real delivery today: the domain and email

`hipcastle.agency` still uses GoDaddy's parking records (A 15.197.148.33 and 3.33.130.190), and `www` follows them. The app's public address is `https://www.hipcastle.agency`, so today:

| Flow | What happens |
|---|---|
| PayFast and Ozow payment confirmations | Sent to the parking page. **A client could pay and the order would stay "awaiting deposit".** |
| Every email link (pay, approve, onboarding, reset password, portal) | Opens the parking page. |
| Replies to hello@ and accounts@ | No mail server (MX) exists, so they can't be delivered. |
| Automated emails from @hipcastle.agency | No SPF or DKIM, but DMARC says *quarantine*, so they're likely to land in spam or be refused. |
| Google search and AI search | Point at the parked domain. |

**Fix in GoDaddy → DNS for hipcastle.agency (about 15 minutes, plus propagation):**

1. **Delete** both A records for `@` (15.197.148.33 and 3.33.130.190), and the `www` CNAME that points to `@`.
2. **Add:**
   - `A @ → 66.241.125.170`
   - `AAAA @ → 2a09:8280:1::211:b2a:0`
   - `CNAME www → hipcastle.fly.dev`
3. **Email (Microsoft 365):** in the Microsoft 365 admin centre, go to Settings → Domains → hipcastle.agency → DNS records, and add exactly what it lists:
   - an **MX** record (looks like `hipcastle-agency.mail.protection.outlook.com`)
   - the **SPF** TXT record `v=spf1 include:spf.protection.outlook.com -all`; if the app sends through another SMTP service, add that service's `include:` too
   - the **autodiscover** CNAME
   - then switch on **DKIM**, which gives two `selector1`/`selector2` CNAMEs
   - keep the existing DMARC record
4. **Check:**
   - `https://www.hipcastle.agency` shows the Hipcastle site
   - Command Centre → Emails → "Send test email" arrives in an inbox, not spam
   - a sandbox PayFast payment marks the invoice as paid

Until then, only `https://hipcastle.fly.dev` works. As a stop-gap, the app's address (`SITE_URL`) could be switched to the fly.dev address, but fixing DNS is the real fix.

## 5. Efficiency and capacity (recommendations)

1. **No intake limit (medium).** The system accepts every order and promises each one the standard timeline. The Command Centre shows open work by role, but nothing warns when the team is over capacity. Recommendation:
   - a weekly capacity setting
   - a "next available start date" shown at checkout when the team is full
   - an Operator alert when open work exceeds capacity
2. **People still do the specialist work.** Milestones are owned by specialist *roles* (the AI Playbooks), and the integrations speed up design, reporting and monitoring. The actual design, code and campaign work still needs your team or freelancers. Assign a project lead to each engagement (Engagements → assigned to).
3. **Feedback timing (low).** Projects only show as "completed", and only ask for feedback, after the 14 or 30-day free-support period ends. Consider asking for the rating at go-live instead, while the client's experience is fresh.
4. **Payments are in sandbox.** Switch PayFast to live, and add Ozow, before taking real orders.
5. **Integrations need their keys** to deliver their reports (see the Integrations page).

## 6. Bottom line

| | Ready? |
|---|---|
| Software: all 84 packages, order to final payment | ✅ Yes, after fixes G1 and G2 |
| Speed and stability under load | ✅ Yes, with large headroom |
| Live website (fly.dev) | ✅ Yes, no page errors |
| Real clients on hipcastle.agency | ❌ **Not until the DNS and email records are fixed (§4)** |
| Taking real money | ❌ Not until PayFast is live |
| Scaling beyond the team's capacity | ⚠️ Needs a capacity limit (§5.1) |
