// crypto.js — تشفير النسخ الاحتياطية وكلمات مرور المزامنة (Web Crypto: PBKDF2 + AES-GCM).
// يعمل في المتصفح وفي Node (globalThis.crypto) — لا يستخدم أي مكتبة خارجية.

export const ENC_APP = 'mazkirati2027';
export const ENC_VERSION = 1;
const PBKDF2_ITER = 150000;
const SYNC_ITER = 120000;

function subtle() {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw new Error('التشفير غير متوفر في هذا المتصفح (يتطلب HTTPS أو localhost)');
  return c.subtle;
}

function randomBytes(n) {
  const c = globalThis.crypto;
  if (!c || !c.getRandomValues) throw new Error('مولّد الأرقام العشوائية غير متوفر');
  const b = new Uint8Array(n);
  c.getRandomValues(b);
  return b;
}

export function bytesToB64(bytes) {
  let s = '';
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function b64ToBytes(b64) {
  const s = atob(String(b64 || ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

/** يشتق مفتاح AES-GCM 256 من عبارة مرور وملح عبر PBKDF2-SHA256 */
export async function deriveKey(passphrase, saltBytes, iterations = PBKDF2_ITER) {
  const pass = String(passphrase ?? '');
  if (!pass) throw new Error('عبارة المرور مطلوبة');
  const sub = subtle();
  const base = await sub.importKey('raw', utf8.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return sub.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** يشفر نصًا ويعيد مغلفًا JSON آمنًا للنقل والتخزين */
export async function encryptString(plainText, passphrase, { iterations = PBKDF2_ITER, aad = '' } = {}) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(passphrase, salt, iterations);
  const params = { name: 'AES-GCM', iv };
  if (aad) params.additionalData = utf8.encode(aad);
  const cipher = await subtle().encrypt(params, key, utf8.encode(String(plainText ?? '')));
  return {
    app: ENC_APP,
    enc: ENC_VERSION,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: iterations,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    data: bytesToB64(new Uint8Array(cipher)),
    ...(aad ? { aad } : {})
  };
}

/** يفك تشفير مغلف أنتجته encryptString؛ يرمي خطأً عند عبارة مرور خاطئة أو ملف تالف */
export async function decryptString(envelope, passphrase) {
  if (!envelope || typeof envelope !== 'object' || envelope.enc !== ENC_VERSION || !envelope.salt || !envelope.iv || !envelope.data) {
    throw new Error('ملف مشفّر غير صالح');
  }
  const iter = Number.isInteger(envelope.iter) ? envelope.iter : PBKDF2_ITER;
  const key = await deriveKey(passphrase, b64ToBytes(envelope.salt), iter);
  try {
    const params = { name: 'AES-GCM', iv: b64ToBytes(envelope.iv) };
    if (envelope.aad) params.additionalData = utf8.encode(envelope.aad);
    const plain = await subtle().decrypt(params, key, b64ToBytes(envelope.data));
    return fromUtf8.decode(plain);
  } catch (e) {
    throw new Error('عبارة المرور غير صحيحة أو الملف تالف');
  }
}

export function isEncryptedEnvelope(obj) {
  return !!(obj && typeof obj === 'object' && obj.app === ENC_APP && obj.enc === ENC_VERSION && obj.alg === 'AES-GCM' && obj.data);
}

/** يشفّر نص النسخة الاحتياطية JSON (المغلف الخارجي) */
export async function encryptBackup(exportJsonText, passphrase) {
  return JSON.stringify(await encryptString(exportJsonText, passphrase, { iterations: PBKDF2_ITER }));
}

/** يفك تشفير نسخة احتياطية مشفرة ويعيد نص JSON الداخلي */
export async function decryptBackup(envelopeOrText, passphrase) {
  const env = typeof envelopeOrText === 'string' ? JSON.parse(envelopeOrText) : envelopeOrText;
  if (!isEncryptedEnvelope(env)) throw new Error('ليست نسخة مشفّرة من مذكرتي 2027');
  return decryptString(env, passphrase);
}

function syncAad(id) {
  return `sync:${id}`;
}

/** مفتاح هوية المزامنة المرسل للخادم: sha256("sync-token:"+id+":"+pass) — لا يكشف عبارة المرور نفسها */
export async function syncToken(id, passphrase) {
  const sub = subtle();
  const digest = await sub.digest('SHA-256', utf8.encode(`sync-token:${id}:${passphrase}`));
  return bytesToHex(digest);
}

export async function encryptForSync(exportJsonText, passphrase, id) {
  return encryptString(exportJsonText, passphrase, { iterations: SYNC_ITER, aad: syncAad(id) });
}

export async function decryptFromSync(envelope, passphrase, id) {
  if (!isEncryptedEnvelope(envelope)) throw new Error('بيانات المزامنة غير صالحة');
  if (envelope.aad !== syncAad(id)) throw new Error('بيانات المزامنة تخص رمز مزامنة آخر');
  return decryptString(envelope, passphrase);
}
