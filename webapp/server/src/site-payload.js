// The public site settings the client needs on first paint (also served at GET /api/site).
// Embedded in every HTML page as a non-executing JSON block so the header (announcement bar,
// WhatsApp, contact details) renders immediately — no layout shift when /api/site arrives.
import { publicSettings } from './settings.js';
import { PROVINCES } from './content.js';
import { availableGateways } from './payments/config.js';
import { turnstileSiteKey } from './botcheck.js';
import { canonicalUrl } from './urls.js';

export const sitePayload = () => ({ ...publicSettings(), site_url: canonicalUrl(), payment_methods: availableGateways(), provinces: PROVINCES, turnstile_site_key: turnstileSiteKey() });

/** <script type="application/json"> is data, not code: allowed by the strict CSP. `<` is escaped so it can't close the tag. */
export const sitePayloadTag = () => `<script type="application/json" id="hc-site">${JSON.stringify(sitePayload()).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')}</script>`;
