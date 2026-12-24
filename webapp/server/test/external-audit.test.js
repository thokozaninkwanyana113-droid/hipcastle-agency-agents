// Fixes from the December 2026 external-tool audit (Lighthouse, axe, Semgrep).
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.SITE_URL = 'https://hipcastle.test';
const { seed } = await import('../src/seed.js');
const { updateSettings } = await import('../src/settings.js');
const { sitePayload, sitePayloadTag } = await import('../src/site-payload.js');
const { hasClientBuild, renderPage } = await import('../src/seo.js');
const { seal, open } = await import('../src/crypto-box.js');
seed({ demo: false, log: () => {} });

test('public settings are embedded in the page as inert JSON (no layout shift), safely escaped', () => {
  updateSettings({ announcement: 'Festive special </script><script>alert(1)</script> book now' });
  const tag = sitePayloadTag();
  assert.match(tag, /^<script type="application\/json" id="hc-site">/);
  assert.equal(tag.match(/<\/script>/g).length, 1, 'the payload cannot close the tag early');
  const json = JSON.parse(tag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
  assert.equal(json.announcement, sitePayload().announcement);
  assert.equal(json.site_url, 'https://hipcastle.test');
  assert.equal(json.notify_email, undefined, 'only public settings are embedded');
  if (hasClientBuild()) assert.match(renderPage('/').html, /id="hc-site"/);
});

test('sealed secrets pin the GCM tag length; tampered or truncated tags are rejected', () => {
  const sealed = seal({ token: 'abc' });
  assert.deepEqual(open(sealed), { token: 'abc' });
  const [v, iv, tag, data] = sealed.split('.');
  const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
  assert.throws(() => open([v, iv, short, data].join('.')), /Invalid secret/);
  const flipped = Buffer.from(tag, 'base64'); flipped[0] ^= 1;
  assert.throws(() => open([v, iv, flipped.toString('base64'), data].join('.')));
});
