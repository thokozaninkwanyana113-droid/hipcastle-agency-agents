// The Specialist Handbook: everything a delivery agent needs to do its job well, beyond its persona.
//   1. House standards — how Hipcastle works (editable in the Command Centre)
//   2. SA business reference — stable local facts and norms (editable; verify before quoting figures)
//   3. Deliverable specs — for every deliverable type: purpose, required contents, definition of done
//   4. Lessons — what clients and reviewers taught us, approved by staff, fed back into future drafts
import { db, rows } from '../db.js';
import { getSettings, updateSettings } from '../settings.js';

export const DEFAULT_HOUSE = `# How we work at Hipcastle

**Who we serve:** South African founders and small-to-medium businesses. They are busy, cost-conscious and sceptical of agency jargon. Every deliverable must earn its fee by being specific, actionable and honest.

## Voice
- Plain South African English (organise, colour, programme). Warm, confident, direct — never hype.
- Lead with the answer. Executive summary first: what we found, what it means, what to do next.
- Short sentences, active voice, concrete nouns. Explain any necessary jargon in one line.
- Money in rand (R12 500, R1,2 million in prose is fine as "R1.2 million"); dates as 4 December 2026; times in SAST.

## Quality bar
- Specific to this client: their name, market, competitors, customers, data. If a paragraph could be pasted into another client's document unchanged, rewrite it.
- Every recommendation has an owner, an effort estimate (S/M/L or days), an expected impact and how we'll measure it.
- Prioritise ruthlessly: a ranked top 3–5, then the rest.
- Use evidence: tool results, connected data, cited research. Mark anything uncertain [VERIFY: …] and anything only the client knows [CLIENT INPUT: …].
- Respect the package: don't promise work, hours or results the client hasn't bought. Suggest upgrades only where genuinely useful, clearly labelled.

## Ethics and law
- Never invent statistics, testimonials, case studies, awards, client names or competitor facts.
- POPIA: personal information only for the stated purpose; no personal data in public content; marketing needs consent (opt-in) and an easy opt-out.
- Don't copy other brands' work, logos, copy or images. Credit sources.
- No guarantees of rankings, leads or revenue.

## Formatting
- Markdown: # title, executive summary, ## sections, tables for comparisons and plans, numbered lists for steps.
- End documents with "Next steps" (who does what by when) unless the spec says otherwise.`;

export const DEFAULT_SA_REFERENCE = `# South African business reference (verify current figures with the official source before quoting them)

- **Tax:** VAT 15% (SARS). VAT registration is compulsory above R1 million taxable turnover in 12 months (voluntary from R50 000). Tax invoices must show the words "Tax Invoice", VAT numbers and VAT amounts.
- **POPIA** (Information Regulator): lawful processing, purpose limitation, consent for direct marketing by electronic communication (opt-in for non-customers; opt-out for existing customers on similar products), every organisation needs a registered Information Officer.
- **Consumer Protection Act:** plain-language terms, cooling-off for direct marketing (5 business days), fair cancellation of fixed-term agreements (20 business days' notice).
- **ECTA:** electronic signatures and click-to-accept agreements are valid for most commercial contracts.
- **B-BBEE:** EMEs (turnover ≤ R10 million) and QSEs (R10–50 million) have simplified verification; EMEs can use a sworn affidavit. Large buyers and government weigh B-BBEE levels in procurement.
- **Government tenders:** suppliers must be on the Central Supplier Database (CSD) with a valid tax compliance status (SARS TCS PIN). eTenders portal (etenders.gov.za) publishes national and provincial tenders. PPPFA preference point systems (80/20 or 90/10) apply.
- **Company registration and IP:** CIPC registers companies and trade marks (Nice classes). Trade mark searches are done on the CIPC e-services portal.
- **Regulated sectors (examples):** PSIRA (security), FSCA (financial services), CIDB (construction grading), HPCSA (health professionals), Advertising Regulatory Board code for advertising claims.
- **Geography:** 9 provinces — Gauteng, Western Cape, KwaZulu-Natal, Eastern Cape, Free State, Limpopo, Mpumalanga, North West, Northern Cape. Main metros: Johannesburg, Tshwane (Pretoria), Ekurhuleni, Cape Town, eThekwini (Durban), Nelson Mandela Bay, Buffalo City, Mangaung.
- **Languages:** 12 official languages (including South African Sign Language). English dominates business online; isiZulu, Afrikaans, isiXhosa and Sesotho matter for local reach.
- **Channels:** WhatsApp is the default customer channel (WhatsApp Business, catalogues, click-to-chat). Facebook remains large across age groups; Instagram and TikTok skew younger; LinkedIn for B2B. Google dominates search; Google Business Profile drives local discovery.
- **Payments:** card, instant EFT (e.g. Ozow), EFT, SnapScan, Zapper, PayFast; cash-on-delivery still common in some segments. Many consumers are data-cost sensitive — keep pages light.
- **Calendar:** public holidays — 1 Jan, 21 Mar (Human Rights), Good Friday, Family Day, 27 Apr (Freedom), 1 May, 16 Jun (Youth), 9 Aug (Women's), 24 Sep (Heritage), 16 Dec (Reconciliation), 25 & 26 Dec; a Sunday holiday moves to Monday. Retail peaks: month-end paydays (25th), Black Friday, festive season; back-to-school in January.`;

// ---------------------------------------------------------------- deliverable specs
const S = (name, purpose, must, done, length = 'As long as needed, no padding') => ({ name, purpose, must, done, length });
export const SPECS = {
  audit: S('Audit', 'Show the client exactly where they stand and what to fix first.', ['Scope and method (what was checked, with which tools/data)', 'Scorecard or summary table of findings with severity', 'Evidence for each finding (tool output, data, screenshots to capture)', 'Competitor comparison where relevant', 'Prioritised fixes: top 3 quick wins, then the rest (effort, impact, owner)', 'Baseline metrics to measure improvement'], ['Every finding has evidence', 'Fixes are ranked and actionable', 'Baselines recorded']),
  strategy: S('Strategy', 'Set direction: where to play, how to win, what to do first.', ['Situation (market, customers, competitors, the client\'s strengths)', 'Objectives with measurable targets and dates', 'Target audience / segments', 'Positioning and key messages', 'Channel or initiative plan with priorities', 'Budget/resource view within the package', 'KPIs and measurement plan', 'Risks and assumptions', '90-day action plan'], ['Targets are measurable', 'Choices are explicit (what we will NOT do)', 'First 90 days are concrete']),
  content_calendar: S('Content calendar', 'A ready-to-run publishing plan.', ['Themes/pillars tied to business goals', 'Calendar table: date, channel, format, topic, goal, CTA', 'Key SA dates and seasonal moments', 'Hashtags/keywords guidance', 'Approval and posting workflow'], ['Dates are realistic and in SAST', 'Every item has a goal and a call to action']),
  content_batch: S('Content batch', 'Finished posts and articles, ready to approve and publish.', ['Each piece complete: copy, headline, CTA, link, image/creative brief, alt text', 'Channel-appropriate length and tone', 'Posts saved to the publishing schedule (save_social_posts) with sensible times', 'SEO title/meta for articles'], ['Copy is final, not placeholder', 'Claims are true and on-brand', 'Each post has a clear CTA']),
  monthly_plan: S('Monthly plan', 'Agree what we will deliver this month and why.', ['Last month in one paragraph (results vs plan)', 'This month\'s priorities (max 5) with expected impact', 'Deliverables and dates', 'KPIs and targets for the month', 'What we need from the client and by when'], ['Fits the package allowance', 'Each priority links to a KPI']),
  kpi_report: S('Performance report', 'Show results honestly and decide what to do next.', ['Headline: the 3 numbers that matter, vs last period and target', 'Table of KPIs (current, previous, change, target)', 'What worked, what didn\'t — and why (evidence)', 'Insights from connected data (use refresh_report)', 'Recommendations and next month\'s focus'], ['Numbers come from real data (no invented figures)', 'Bad news is reported plainly', 'Each insight leads to an action']),
  ads_audit: S('Ad account audit', 'Find wasted spend and the fastest path to cheaper results.', ['Account structure and tracking health', 'Spend, results, cost per result by campaign (real data)', 'Wasted spend findings with rand amounts', 'Audience, creative and bidding observations', 'Prioritised fixes; propose specific changes with propose_ad_change where an ad account is linked'], ['Every rand figure comes from data', 'Proposed changes fit the monthly cap']),
  ad_creative: S('Ad creative', 'New ad variations ready to test.', ['3–6 variations per ad set: headline, primary text, description, CTA', 'Creative brief per variation (visual, format, aspect ratio)', 'Hypothesis for each variation and how we\'ll judge it', 'Compliance check (ARB code, platform policies, no unfounded claims)'], ['Copy within platform character limits', 'Each variation tests one idea']),
  sales_research: S('Sales discovery', 'Understand how the client sells today and where deals are lost.', ['Interview guide and question bank (team and customers)', 'Findings template with [CLIENT INPUT] where interviews are needed', 'Current funnel and conversion assumptions', 'Hypotheses to validate'], ['Guides are ready to use', 'Gaps are marked for client input']),
  icp: S('Ideal customer profile', 'Define exactly who to sell to and how they buy.', ['Firmographics / demographics', '2–4 buyer personas: goals, pains, objections, triggers, where they spend time', 'Buying process and decision makers', 'Disqualifiers', 'Messaging per persona'], ['Personas are grounded in the client\'s data or marked to verify']),
  sales_playbook: S('Sales playbook', 'Give the team a repeatable way to win deals.', ['Pipeline stages with entry/exit criteria', 'Call script and discovery questions', 'Objection handling table', 'Email and LinkedIn/WhatsApp sequences (ready-to-send copy)', 'Follow-up cadence and CRM hygiene rules', 'Metrics to track'], ['Copy is ready to use', 'POPIA-compliant outreach (consent, opt-out)']),
  tender_response: S('Tender / proposal', 'A compliant, persuasive response.', ['Compliance checklist (CSD, tax status, B-BBEE, mandatory documents) with status', 'Understanding of requirements mapped to the specification', 'Methodology and plan', 'Team and experience (only real facts — [CLIENT INPUT] otherwise)', 'Pricing structure placeholders for the client to complete'], ['Every mandatory requirement is addressed', 'Nothing invented about experience or references']),
  research_plan: S('Research plan', 'Design research that answers the client\'s real question.', ['Research questions and decisions they inform', 'Method (desk, survey, interviews) and why', 'Sample and recruitment', 'Instruments (survey/interview guide)', 'Timeline, ethics and POPIA consent'], ['Questions link to decisions', 'Instruments are ready to field']),
  research_report: S('Research report / insights', 'Turn evidence into decisions.', ['Key findings first (with confidence level)', 'Evidence and sources (cited)', 'Implications for the client', 'Recommendations', 'Limitations'], ['Every claim is sourced or marked [VERIFY]', 'Implications are specific']),
  requirements: S('Requirements', 'Agree what will be built, precisely.', ['Goals and success metrics', 'User roles', 'Prioritised features (MoSCoW) with user stories', 'Acceptance criteria for each must-have', 'Non-functional needs (performance, POPIA, accessibility, devices, data costs)', 'Out of scope', 'Open questions'], ['Every must-have has testable acceptance criteria']),
  architecture: S('Architecture decision record', 'Explain the technical approach and why.', ['Context and constraints (budget, hosting, team skills)', 'Options considered with trade-offs', 'Decision and rationale', 'Data model (entities and relationships table)', 'Integrations (payments, email, WhatsApp)', 'Security and POPIA', 'Risks'], ['Decision is justified against alternatives']),
  qa_report: S('QA / release-readiness report', 'Decide whether it is ready to launch.', ['Scope and environments/devices tested', 'Results summary (pass/fail counts)', 'Findings table: issue, severity, steps, evidence (use audit_website)', 'Performance, accessibility and SEO results', 'Release recommendation (go / go with fixes / no-go)'], ['Severity is consistent', 'Recommendation is explicit']),
  security_review: S('Security checklist', 'Show the product is safe to launch.', ['Checklist (HTTPS, headers, auth, passwords, backups, updates, access control, POPIA)', 'Findings with severity and fix', 'Evidence (use audit_website for headers)'], ['High findings have fixes']),
  test_plan: S('Test plan', 'Define how quality will be proven.', ['Critical user journeys', 'Test cases per journey', 'Devices/browsers (SA market share realities: Android-heavy, mid-range phones)', 'Accessibility and performance targets', 'Entry/exit criteria'], ['Journeys cover money and data paths']),
  product_spec: S('Product spec / roadmap', 'Decide what to build next and why.', ['Problem and evidence', 'Opportunities scored (impact, confidence, effort)', 'Roadmap (now / next / later)', 'Specs with success metrics', 'Dependencies and risks'], ['Scoring is explicit', 'Metrics defined per item']),
  project_plan: S('Project charter / plan', 'Run the project predictably.', ['Objectives and scope', 'RACI table', 'Milestones and dates', 'Risks and mitigations', 'Communication rhythm', 'Change control'], ['Every milestone has an owner and date']),
  process_docs: S('Processes / runbooks / knowledge base', 'Let people do the work without asking.', ['Purpose and when to use', 'Step-by-step procedures', 'Roles and SLAs', 'Templates (replies, checklists)', 'Escalation path'], ['Steps are testable by a newcomer']),
  design_doc: S('Design research / guidelines', 'Guide consistent, effective design.', ['Audience and positioning insights', 'Brand foundations (purpose, personality, voice)', 'Visual system (colour with HEX/RGB, type, imagery, layout) — use the client brand kit when present', 'Do and don\'t examples', 'Accessibility guidance (contrast, alt text)'], ['Uses the client\'s real brand assets', 'Contrast meets WCAG AA']),
  game_doc: S('Game / XR design document', 'Align everyone on the experience.', ['Concept and target players', 'Core loop / interaction model', 'Features and scope per milestone', 'Platforms and performance budgets', 'Art and audio direction', 'Risks'], ['Scope fits the package']),
  handover: S('Handover pack', 'Transfer ownership cleanly.', ['What was delivered (with links)', 'Accounts and access to transfer (never include passwords — use a password manager share)', 'How to run and maintain it', 'Support terms (free support period, care plan options)', 'Recommended next steps'], ['No secrets in the document', 'Client can operate without us']),
  board_pack: S('Board pack / governance', 'Give leadership what they need to decide.', ['One-page summary', 'KPIs vs targets', 'Decisions needed', 'Risks and issues', 'Roadmap status'], ['Decisions are explicit']),
  general: S('Deliverable', 'Deliver the milestone outcome to a high standard.', ['Executive summary', 'Specific findings or content', 'Recommendations with priority and owner', 'Next steps'], ['Specific to this client']),
  site: S('Website prototype', 'A clickable prototype the client can review.', ['Home plus core pages (services, about, contact)', 'Client\'s real offer and copy (no lorem ipsum)', 'Brand kit colours and fonts when present', 'WhatsApp and phone CTAs', 'Mobile-first, accessible, light pages'], ['Every page linked', 'No placeholder copy except marked [CLIENT INPUT]']),
};

const KEY_TYPES = {
  audit: 'audit', system_audit: 'design_doc', strategy: 'strategy', calendar: 'content_calendar', content: 'content_batch', plan: 'monthly_plan', report: 'kpi_report',
  insights: 'research_report', handover: 'handover', discovery: 'sales_research', icp: 'icp', playbook: 'sales_playbook', pipeline: 'kpi_report', proposals: 'tender_response',
  interviews: 'sales_research', synthesis: 'product_spec', roadmap: 'product_spec', trends: 'research_report', specs: 'product_spec', baseline: 'product_spec',
  charter: 'project_plan', tooling: 'project_plan', processes: 'process_docs', kb: 'process_docs', compliance: 'security_review', docs: 'process_docs',
  requirements: 'requirements', architecture: 'architecture', qa: 'qa_report', security: 'security_review', sprints: 'kpi_report',
  research: 'design_doc', system: 'design_doc', screens: 'site', design: 'research_plan', desk: 'research_report', analysis: 'research_report', fieldwork: 'research_report',
  gdd: 'game_doc', levels: 'game_doc', playtest: 'qa_report', concept: 'game_doc', ux: 'game_doc', perf: 'qa_report', lab: 'product_spec',
  assessment: 'audit', actionplan: 'strategy', workshop: 'strategy', readiness: 'audit', playbooks: 'process_docs', office: 'project_plan', board: 'board_pack',
  creative: 'ad_creative', plan_test: 'test_plan', accessibility: 'qa_report', performance: 'qa_report', kickoff: 'project_plan',
};
// Service-specific overrides where the same key means different things.
const SERVICE_KEY_TYPES = {
  'paid-media': { audit: 'ads_audit' }, testing: { plan: 'test_plan', report: 'qa_report' }, engineering: { design: 'site', audit: 'audit' },
  specialized: { design: 'architecture' }, strategy: { roadmap: 'strategy' }, sales: { audit: 'audit' }, 'project-management': { plan: 'project_plan' },
};
export function specTypeFor(serviceSlug, key, kind = 'document') {
  if (kind === 'site') return 'site';
  const k = String(key || '').replace(/_c\d+$/, '');
  return SERVICE_KEY_TYPES[serviceSlug]?.[k] || KEY_TYPES[k] || 'general';
}
export const specFor = (serviceSlug, key, kind) => ({ type: specTypeFor(serviceSlug, key, kind), ...SPECS[specTypeFor(serviceSlug, key, kind)] });

export function specText(spec) {
  return `# Deliverable spec: ${spec.name}\n**Purpose:** ${spec.purpose}\n\n**Must include:**\n${spec.must.map((x) => `- ${x}`).join('\n')}\n\n**Definition of done:**\n${spec.done.map((x) => `- ${x}`).join('\n')}\n\n**Length:** ${spec.length}`;
}

// ---------------------------------------------------------------- editable texts
export const houseStandards = () => getSettings().handbook_house || DEFAULT_HOUSE;
export const saReference = () => getSettings().handbook_sa || DEFAULT_SA_REFERENCE;
export function saveHandbook({ house, sa }) {
  updateSettings({ ...(house !== undefined && { handbook_house: house || '' }), ...(sa !== undefined && { handbook_sa: sa || '' }) });
}

// ---------------------------------------------------------------- lessons (team memory)
export function lessonsFor(serviceSlug, type, limit = 12) {
  return rows(db.prepare(`SELECT lesson FROM specialist_lessons WHERE status = 'active' AND (service_slug IS NULL OR service_slug = ?) AND (spec_type IS NULL OR spec_type = ?)
    ORDER BY (service_slug IS NOT NULL) + (spec_type IS NOT NULL) DESC, id DESC LIMIT ?`).all(serviceSlug, type, limit)).map((l) => l.lesson);
}
/** A client asked for changes: propose a lesson for staff to generalise and approve. */
export function proposeLessonFromFeedback(m, serviceSlug, feedback) {
  const type = specTypeFor(serviceSlug, m.key);
  db.prepare(`INSERT INTO specialist_lessons (service_slug, spec_type, lesson, source, source_ref, status) VALUES (?, ?, ?, 'client_feedback', ?, 'proposed')`)
    .run(serviceSlug, type, `Client feedback on “${m.title}”: ${String(feedback).slice(0, 600)}`, `milestone-${m.id}`);
}
