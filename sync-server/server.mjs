#!/usr/bin/env node
// server.mjs — خادم مزامنة صغير بلا أي تبعيات لتطبيق «مذكرتي 2027».
// الخادم لا يفك التشفير أبدًا: يخزّن «مغلفًا مشفّرًا» (AES-GCM) لكل رمز مزامنة،
// ويحميه بمفتاح هوية مشتق يرسله العميل في ترويسة Authorization.
//
// التشغيل:  node server.mjs            (المنفذ 8787 افتراضيًا، أو PORT)
//          DATA_DIR=./data node server.mjs
// الواجهة:  PUT  /api/sync/:id   الجسم: { v:1, updatedAt, blob }   → { ok, updatedAt }
//           GET  /api/sync/:id   → { v, updatedAt, blob } أو 404
//           GET  /api/sync/:id/info → { v, updatedAt } (بدون البيانات)
//           GET  /health         → { ok: true }
import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const TOKEN_RE = /^[a-f0-9]{32,128}$/i;
const MAX_BODY = 8 * 1024 * 1024;

function sha256(s) {
  return createHash('sha256').update(s).digest('hex');
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch (e) {
    return false;
  }
}

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, PUT, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'cache-control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('الطلب أكبر من الحد المسموح'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createSyncServer({ dataDir = path.join(process.cwd(), 'data'), log = () => {} } = {}) {
  const dir = path.resolve(dataDir);
  const fileOf = id => path.join(dir, `${id}.json`);

  async function readRecord(id) {
    try {
      const raw = await fs.readFile(fileOf(id), 'utf8');
      const rec = JSON.parse(raw);
      return rec && rec.id === id ? rec : null;
    } catch (e) {
      return null;
    }
  }

  async function writeRecord(rec) {
    await fs.mkdir(dir, { recursive: true });
    const target = fileOf(rec.id);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(rec));
    await fs.rename(tmp, target);
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'OPTIONS') {
        send(res, 204, {});
        return;
      }
      if (req.method === 'GET' && url.pathname === '/health') {
        send(res, 200, { ok: true, service: 'mazkirati-sync', maxBytes: MAX_BODY });
        return;
      }
      const m = /^\/api\/sync\/([^/]+)(\/info)?$/.exec(url.pathname);
      if (!m) {
        send(res, 404, { error: 'المسار غير موجود' });
        return;
      }
      const id = decodeURIComponent(m[1]);
      const infoOnly = !!m[2];
      if (!ID_RE.test(id)) {
        send(res, 400, { error: 'رمز المزامنة غير صالح' });
        return;
      }
      const auth = String(req.headers.authorization || '');
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!TOKEN_RE.test(token)) {
        send(res, 401, { error: 'مفتاح المزامنة مطلوب' });
        return;
      }
      const tokenHash = sha256(token);

      if (req.method === 'GET') {
        const rec = await readRecord(id);
        if (!rec) {
          send(res, 404, { error: 'لا توجد نسخة سحابية لهذا الرمز بعد' });
          return;
        }
        if (!safeEqualHex(rec.tokenHash, tokenHash)) {
          send(res, 403, { error: 'مفتاح المزامنة غير مطابق' });
          return;
        }
        if (infoOnly) send(res, 200, { v: rec.v, updatedAt: rec.updatedAt });
        else send(res, 200, { v: rec.v, updatedAt: rec.updatedAt, blob: rec.blob });
        return;
      }

      if (req.method === 'PUT') {
        if (infoOnly) {
          send(res, 405, { error: 'الطريقة غير مدعومة' });
          return;
        }
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch (e) {
          send(res, e.status || 400, { error: e.status ? e.message : 'جسم الطلب ليس JSON صالحًا' });
          return;
        }
        const blob = body && body.blob;
        if (!blob || typeof blob !== 'object' || blob.enc !== 1 || blob.alg !== 'AES-GCM' || !blob.data || !blob.salt || !blob.iv) {
          send(res, 400, { error: 'المغلف المشفّر غير صالح' });
          return;
        }
        const updatedAt = typeof body.updatedAt === 'string' ? body.updatedAt : new Date().toISOString();
        const existing = await readRecord(id);
        if (existing && !safeEqualHex(existing.tokenHash, tokenHash)) {
          send(res, 403, { error: 'مفتاح المزامنة غير مطابق' });
          return;
        }
        const rec = { id, v: 1, tokenHash: existing ? existing.tokenHash : tokenHash, updatedAt, blob };
        await writeRecord(rec);
        log(`sync PUT ${id} ${updatedAt}`);
        send(res, 200, { ok: true, updatedAt });
        return;
      }

      send(res, 405, { error: 'الطريقة غير مدعومة' });
    } catch (err) {
      log(`error: ${err && err.message}`);
      send(res, 500, { error: 'خطأ داخلي في الخادم' });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  const dataDir = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
  const server = createSyncServer({ dataDir, log: msg => console.log(msg) });
  server.listen(port, host, () => {
    console.log(`Mazkirati sync server listening on http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    console.log(`Data directory: ${path.resolve(dataDir)}`);
    console.log('Store only encrypted blobs. Put it behind HTTPS (reverse proxy) before using it on the public internet.');
  });
}
