// backup.js — نسخ احتياطية تلقائية داخل المتصفح (آخر 3 أيام) لحماية إضافية من مسح البيانات بالخطأ.
// النسخ التلقائية محلية وغير مشفّرة؛ للتصدير الخارجي استخدم النسخة المشفّرة بعبارة مرور.

export const AUTO_PREFIX = 'mazkirati2027.autobackup.';
export const AUTO_MAX_DAYS = 3;

function dateKeys(storage) {
  const out = [];
  if (!storage) return out;
  out.push(...(storage.length !== undefined ? Array.from({ length: storage.length }, (_, i) => storage.key(i)) : Object.keys(storage)));
  return out
    .filter(k => typeof k === 'string' && k.startsWith(AUTO_PREFIX))
    .map(k => k.slice(AUTO_PREFIX.length))
    .sort()
    .reverse();
}

export function autoBackupKey(dayStr) {
  return `${AUTO_PREFIX}${dayStr}`;
}

/**
 * يحفظ لقطة JSON للحالة تحت تاريخ اليوم (YYYY-MM-DD) ويحذف ما زاد عن 3 أيام.
 * storage: localStorage أو بديل للاختبار. يعيد {saved, day, pruned} أو {saved:false, error}.
 */
export function saveAutoBackup(storage, state, dayStr, nowMs = Date.now()) {
  if (!storage) return { saved: false, error: 'التخزين غير متاح' };
  try {
    const key = autoBackupKey(dayStr);
    const payload = JSON.stringify({
      app: 'mazkirati2027-autobackup',
      savedAt: new Date(nowMs).toISOString(),
      day: dayStr,
      data: state
    });
    const prev = storage.getItem(key);
    let wrote = false;
    if (prev !== payload) {
      storage.setItem(key, payload);
      wrote = true;
    }
    let pruned = 0;
    const keys = dateKeys(storage);
    for (const d of keys.slice(AUTO_MAX_DAYS)) {
      storage.removeItem(autoBackupKey(d));
      pruned++;
    }
    return { saved: true, wrote, day: dayStr, pruned, bytes: payload.length };
  } catch (e) {
    return { saved: false, error: 'تعذر حفظ النسخة التلقائية (قد تكون مساحة التخزين ممتلئة)' };
  }
}

/** قائمة النسخ التلقائية مرتبة من الأحدث: [{day, bytes, savedAt}] */
export function listAutoBackups(storage) {
  if (!storage) return [];
  return dateKeys(storage).map(day => {
    const raw = storage.getItem(autoBackupKey(day)) || '';
    let savedAt = '';
    try { savedAt = JSON.parse(raw).savedAt || ''; } catch (e) { /* تجاهل */ }
    return { day, bytes: raw.length, savedAt };
  });
}

/** نص نسخة قابلة للاستيراد عبر store.importJson */
export function readAutoBackup(storage, day) {
  const raw = storage && storage.getItem(autoBackupKey(day));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.app !== 'mazkirati2027-autobackup' || !parsed.data) return null;
    return JSON.stringify({ app: 'mazkirati2027', format: 1, exportedAt: parsed.savedAt, data: parsed.data });
  } catch (e) {
    return null;
  }
}
