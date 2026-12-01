// Signed, unguessable preview links for website-prototype drafts. The prototype is served from
// /p/<draftId>/<token>/<file> with a sandboxing CSP (no scripts, opaque origin), so it can't touch
// the portal's session even though it is on the same domain.
import { createHmac } from 'node:crypto';
import { db } from '../db.js';
import { canonicalUrl } from '../urls.js';

const secret = () => process.env.JWT_SECRET || 'dev-only-secret-change-me';
export const previewToken = (draftId) => createHmac('sha256', secret()).update(`preview:${draftId}`).digest('base64url').slice(0, 32);
export const previewUrl = (draftId, file = 'index.html') => `${canonicalUrl()}/p/${draftId}/${previewToken(draftId)}/${file}`;

const CSP = "default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' https: data:; frame-ancestors 'self'; form-action 'none'; base-uri 'none'; sandbox allow-popups allow-popups-to-escape-sandbox";

/** Express handler for GET /p/:id/:token/:file */
export function servePreview(req, res) {
  const id = Number(req.params.id);
  const file = String(req.params.file || 'index.html').toLowerCase();
  const ok = Number.isInteger(id) && id > 0 && req.params.token === previewToken(id);
  const d = ok && db.prepare("SELECT status FROM deliverable_drafts WHERE id = ? AND kind = 'site' AND status IN ('ready','sent')").get(id);
  const f = d && db.prepare('SELECT content FROM draft_files WHERE draft_id = ? AND path = ?').get(id, file);
  if (!f) return res.status(404).type('text/plain').send('Preview not found');
  // The sandboxed (opaque-origin) page must be allowed to load its own stylesheet.
  res.set({ 'Content-Security-Policy': CSP, 'Cross-Origin-Resource-Policy': 'cross-origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' })
    .type(file.endsWith('.css') ? 'text/css' : 'text/html').send(f.content);
}

/** A ZIP of the prototype files (stored, uncompressed) for hand-off. */
import { crc32 } from 'node:zlib';
export function zipFiles(files) {
  const local = []; const central = []; let offset = 0;
  for (const { path, content } of files) {
    const name = Buffer.from(path); const data = Buffer.from(content); const crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    local.push(h, name, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
