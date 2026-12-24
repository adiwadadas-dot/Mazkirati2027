// lock.js — قفل التطبيق برمز PIN (4–8 أرقام) لنسخة الويب.
// يُخزَّن الملح والبصمة (SHA-256) فقط، ولا تُحفظ عبارة PIN نفسها.

export const PIN_KEY = 'mazkirati2027.lock.v1';
export const UNLOCK_SESSION_KEY = 'mazkirati2027.unlocked';

function subtle() {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw new Error('التشفير غير متوفر في هذا المتصفح (يتطلب HTTPS أو localhost)');
  return c.subtle;
}

function randomHex(nBytes) {
  const b = new Uint8Array(nBytes);
  globalThis.crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

export function validPinFormat(pin) {
  return /^\d{4,8}$/.test(String(pin ?? ''));
}

/** بصمة PIN = hex(SHA-256("mazkirati-pin:" + salt + ":" + pin)) */
export async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`mazkirati-pin:${salt}:${pin}`);
  const digest = await subtle().digest('SHA-256', data);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function createPinRecord(pin) {
  if (!validPinFormat(pin)) throw new Error('رمز PIN يجب أن يكون من 4 إلى 8 أرقام');
  const salt = randomHex(16);
  const hash = await hashPin(pin, salt);
  return { enabled: true, salt, hash, createdAt: Date.now(), version: 1 };
}

export async function verifyPinRecord(record, pin) {
  if (!record || !record.enabled || !record.salt || !record.hash) return true;
  if (!validPinFormat(pin)) return false;
  return (await hashPin(pin, record.salt)) === record.hash;
}

export function readPinRecord(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(PIN_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw);
    return rec && rec.enabled && rec.salt && rec.hash ? rec : null;
  } catch (e) {
    return null;
  }
}

export function writePinRecord(record, storage = globalThis.localStorage) {
  if (!storage) return;
  if (record) storage.setItem(PIN_KEY, JSON.stringify(record));
  else storage.removeItem(PIN_KEY);
}

export function pinEnabled(storage = globalThis.localStorage) {
  return !!readPinRecord(storage);
}

export function isSessionUnlocked(session = globalThis.sessionStorage) {
  try {
    return !!(session && session.getItem(UNLOCK_SESSION_KEY) === '1');
  } catch (e) {
    return false;
  }
}

export function markSessionUnlocked(session = globalThis.sessionStorage) {
  try { if (session) session.setItem(UNLOCK_SESSION_KEY, '1'); } catch (e) { /* تجاهل */ }
}

export function clearSessionUnlocked(session = globalThis.sessionStorage) {
  try { if (session) session.removeItem(UNLOCK_SESSION_KEY); } catch (e) { /* تجاهل */ }
}

export function shouldShowLock(storage = globalThis.localStorage, session = globalThis.sessionStorage) {
  return pinEnabled(storage) && !isSessionUnlocked(session);
}
