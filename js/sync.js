// sync.js — عميل المزامنة السحابية الاختيارية مع خادم متوافق (sync-server/server.mjs أو أي خادم بنفس الواجهة).
// الخادم لا يرى إلا بيانات مشفّرة (AES-GCM) ومفتاح هوية مشتق؛ لا يُرسل عبارة المرور ولا البيانات الصريحة.
import { syncToken, encryptForSync, decryptFromSync, isEncryptedEnvelope } from './crypto.js';

export function normalizeSyncConfig(cfg = {}) {
  const url = String(cfg.url ?? '').trim().replace(/\/+$/, '');
  const id = String(cfg.id ?? '').trim();
  const pass = String(cfg.pass ?? '');
  return { url, id, pass };
}

export function validSyncConfig(cfg) {
  const c = normalizeSyncConfig(cfg);
  if (!/^https?:\/\/[^\s]+$/i.test(c.url)) return { ok: false, error: 'أدخل رابط خادم المزامنة (http أو https)' };
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(c.id)) return { ok: false, error: 'رمز المزامنة يجب أن يكون 6 إلى 64 حرفًا لاتينيًا/رقمًا (بدون مسافات)' };
  if (c.pass.length < 8) return { ok: false, error: 'عبارة مرور المزامنة يجب أن تكون 8 أحرف على الأقل' };
  return { ok: true, config: c };
}

async function authHeaders(cfg) {
  const token = await syncToken(cfg.id, cfg.pass);
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

/** يرفع نسخة مشفّرة إلى الخادم. exportObjectJson هو ناتج store.exportJson() */
export async function pushToCloud(exportObjectJson, cfgIn, fetchImpl = globalThis.fetch) {
  const cfg = normalizeSyncConfig(cfgIn);
  const headers = await authHeaders(cfg);
  const blob = await encryptForSync(exportObjectJson, cfg.pass, cfg.id);
  const updatedAt = new Date().toISOString();
  const res = await fetchImpl(`${cfg.url}/api/sync/${encodeURIComponent(cfg.id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ v: 1, updatedAt, blob })
  });
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).error || ''; } catch (e) { /* تجاهل */ }
    throw new Error(msg || `فشل الرفع (HTTP ${res.status})`);
  }
  const data = await res.json().catch(() => ({}));
  return { updatedAt: data.updatedAt || updatedAt };
}

/** يجلب النسخة المشفّرة ويفكها؛ يعيد null إذا لم توجد نسخة على الخادم */
export async function pullFromCloud(cfgIn, fetchImpl = globalThis.fetch) {
  const cfg = normalizeSyncConfig(cfgIn);
  const headers = await authHeaders(cfg);
  const res = await fetchImpl(`${cfg.url}/api/sync/${encodeURIComponent(cfg.id)}`, { method: 'GET', headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).error || ''; } catch (e) { /* تجاهل */ }
    throw new Error(msg || `فشل الجلب (HTTP ${res.status})`);
  }
  const data = await res.json();
  if (!data || !isEncryptedEnvelope(data.blob)) throw new Error('استجابة الخادم غير صالحة');
  const text = await decryptFromSync(data.blob, cfg.pass, cfg.id);
  return { text, updatedAt: data.updatedAt || '' };
}

/** لقطة معلومات فقط (بدون فك تشفير) لمعرفة وقت آخر رفع */
export async function cloudInfo(cfgIn, fetchImpl = globalThis.fetch) {
  const cfg = normalizeSyncConfig(cfgIn);
  const headers = await authHeaders(cfg);
  const res = await fetchImpl(`${cfg.url}/api/sync/${encodeURIComponent(cfg.id)}/info`, { method: 'GET', headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
