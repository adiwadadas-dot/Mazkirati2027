// notify.js — تذكيرات محلية عبر إشعارات المتصفح.
// لا يوجد خادم دفع: الإشعارات تعمل والتطبيق مفتوح (تذكير يومي + تذكير كل مهمة/بند جدول في وقته)،
// أو في الخلفية إذا دعم المتصفح «المزامنة الدورية» (Periodic Background Sync) بعد تثبيت التطبيق.
import { Dates, Money, toEpochDay } from './core.js';
import { debtStats, lowStock } from './calc.js';

export const REMINDER_CACHE = 'mazkirati-reminders';
export const REMINDER_URL = './reminders.json';
const SHOWN_KEY = 'mazkirati2027.notified';
export const TIMED_GRACE_MIN = 15;

export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission() {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

export async function requestNotificationPermission() {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch (e) {
    return 'denied';
  }
}

/** يعرض إشعارًا عبر عامل الخدمة إن أمكن (حتى يعمل النقر عليه) */
export async function showAppNotification(title, body, tag = 'mazkirati', url = './#/home') {
  if (notificationPermission() !== 'granted') return false;
  const options = {
    body,
    tag,
    lang: 'ar',
    dir: 'rtl',
    icon: './icons/icon-192.png',
    badge: './icons/favicon-32.png',
    data: { url }
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg && reg.showNotification) {
      await reg.showNotification(title, options);
      return true;
    }
    new Notification(title, options);
    return true;
  } catch (e) {
    console.warn('تعذر عرض الإشعار', e);
    return false;
  }
}

/**
 * التذكيرات اليومية المستحقة في يوم معيّن (دالة نقية قابلة للاختبار).
 * تعيد [{ tag, title, body, url }]
 */
export function dueReminders(state, todayE) {
  const out = [];
  const openTasks = (state.tasks || []).filter(t => t.status !== 'مكتمل' && t.status !== 'ملغى');
  const todayTasks = openTasks.filter(t => t.dueDate === todayE);
  const lateTasks = openTasks.filter(t => t.dueDate < todayE);
  if (todayTasks.length) {
    out.push({ tag: 'tasks-today', title: `مهام اليوم (${todayTasks.length})`, body: todayTasks.slice(0, 3).map(t => t.title).join(' • '), url: './#/tasks' });
  }
  if (lateTasks.length) {
    out.push({ tag: 'tasks-late', title: `مهام متأخرة (${lateTasks.length})`, body: lateTasks.slice(0, 3).map(t => t.title).join(' • '), url: './#/tasks' });
  }
  const em = (state.emergencies || []).filter(e => (e.status === 'مفتوح' || e.status === 'يحتاج إعادة جدولة') && e.dueDate <= todayE);
  if (em.length) {
    out.push({ tag: 'emergencies', title: `أعمال طارئة (${em.length})`, body: em.slice(0, 3).map(e => e.title).join(' • '), url: './#/emergency' });
  }
  const alertDays = state.settings?.debtAlertDays ?? 3;
  const debts = (state.debts || [])
    .map(d => debtStats(d, state.debtPayments || [], todayE, alertDays))
    .filter(s => s.remaining > 0 && (s.overdue || s.dueSoon));
  if (debts.length) {
    out.push({
      tag: 'debts',
      title: `ديون تحتاج انتباهك (${debts.length})`,
      body: debts.slice(0, 3).map(s => `${s.debt.personName}: ${Money.format(s.remaining)}`).join(' • '),
      url: './#/debts'
    });
  }
  if (state.settings?.notifyLowStock !== false) {
    const low = lowStock(state.products || []);
    if (low.length) {
      out.push({
        tag: 'low-stock',
        title: `مخزون منخفض (${low.length})`,
        body: low.slice(0, 4).map(p => `${p.name} (${p.stockQty})`).join(' • '),
        url: './#/shop'
      });
    }
  }
  return out;
}

/**
 * تذكيرات موقوتة لكل مهمة/بند جدول في وقتها (دالة نقية).
 * now: Date بالتوقيت المحلي. تعيد العناصر المستحقة خلال آخر TIMED_GRACE_MIN دقيقة تقريبًا.
 */
export function dueTimedReminders(state, now = new Date(), graceMin = TIMED_GRACE_MIN) {
  const out = [];
  const todayE = toEpochDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const settings = state.settings || {};
  const due = (triggerMin) => nowMin >= triggerMin && nowMin <= triggerMin + graceMin;

  if (settings.notifyScheduleItems !== false) {
    const dayIdx = Dates.dayIndex(todayE);
    for (const s of state.schedule || []) {
      if (!s.isActive || !s.remindEnabled || s.dayIndex !== dayIdx || s.startMin == null) continue;
      const before = Math.max(0, Math.trunc(s.remindBeforeMin ?? 10));
      const trigger = Math.max(0, s.startMin - before);
      if (!due(trigger)) continue;
      out.push({
        key: `sched:${s.id}:${todayE}`,
        kind: 'schedule',
        tag: `sched-${s.id}`,
        title: 'تذكير ببند في جدولك',
        body: `${Dates.formatTime(s.startMin)} — ${s.title}${s.goalId ? '' : ''}`,
        url: './#/calendar',
        atMin: trigger
      });
    }
  }
  if (settings.notifyTaskItems !== false) {
    for (const t of state.tasks || []) {
      if (t.status === 'مكتمل' || t.status === 'ملغى') continue;
      if (t.dueDate !== todayE || t.dueTime == null || !t.reminderEnabled) continue;
      if (t.autoSource && String(t.autoSource).startsWith('schedule:')) continue; // يُغطى عبر بند الجدول
      const before = Math.max(0, Math.trunc(t.reminderMinutes ?? 15));
      const trigger = Math.max(0, t.dueTime - before);
      if (!due(trigger)) continue;
      out.push({
        key: `task:${t.id}:${todayE}`,
        kind: 'task',
        tag: `task-${t.id}`,
        title: 'تذكير بمهمة',
        body: `${Dates.formatTime(t.dueTime)} — ${t.title}`,
        url: './#/tasks',
        atMin: trigger
      });
    }
  }
  return out;
}

function readShown() {
  let shown = {};
  try {
    shown = JSON.parse(localStorage.getItem(SHOWN_KEY) || '{}') || {};
  } catch (e) {
    shown = {};
  }
  if (!shown.timed || typeof shown.timed !== 'object') shown.timed = {};
  return shown;
}

/**
 * يرسل التذكيرات المستحقة: اليومية مرة واحدة بعد وقت التذكير، والموقوتة عند وقتها.
 * يعيد قائمة التذكيرات التي أُرسلت في هذه الدعوة.
 */
export async function maybeNotify(state, now = new Date()) {
  if (!state.settings?.notificationsEnabled || notificationPermission() !== 'granted') return [];
  const sent = [];
  const todayE = Dates.todayEpoch(now);
  const nowMin = Dates.nowMinutes(now);
  const shown = readShown();
  let dirty = false;

  // 1) التذكير اليومي المجمّع
  if (nowMin >= (state.settings.notifyTimeMin ?? 20 * 60) && shown.day !== todayE) {
    const items = dueReminders(state, todayE);
    for (const item of items) {
      if (await showAppNotification(item.title, item.body, item.tag, item.url || './#/home')) sent.push(item);
    }
    shown.day = todayE;
    dirty = true;
  }

  // 2) التذكيرات الموقوتة (كل مهمة/بند في وقته) مع منع التكرار
  for (const item of dueTimedReminders(state, now)) {
    if (shown.timed[item.key]) continue;
    shown.timed[item.key] = Date.now();
    dirty = true;
    if (await showAppNotification(item.title, item.body, item.tag, item.url)) sent.push(item);
  }
  // تنظيف مفاتيح الأيام القديمة
  const prefix = `:${todayE}`;
  for (const k of Object.keys(shown.timed)) {
    if (!k.endsWith(prefix)) delete shown.timed[k];
  }

  if (dirty) {
    try { localStorage.setItem(SHOWN_KEY, JSON.stringify(shown)); } catch (e) { /* تجاهل */ }
  }
  return sent;
}

/** لقطة بالأعمال القادمة (14 يومًا) + التذكيرات الموقوتة لليوم والغد، يقرأها عامل الخدمة في المزامنة الدورية */
export async function syncReminderSnapshot(state) {
  if (typeof caches === 'undefined') return false;
  // Cache API غير مدعوم على file:// (نسخة الملف الواحد) ولا معنى للقطة بدون عامل خدمة
  if (typeof location !== 'undefined' && !/^https?:$/.test(location.protocol)) return false;
  const todayE = Dates.todayEpoch();
  const items = [];
  for (const t of state.tasks || []) {
    if (t.status !== 'مكتمل' && t.status !== 'ملغى' && t.dueDate >= todayE && t.dueDate <= todayE + 14) {
      items.push({ date: t.dueDate, kind: 'مهمة', title: t.title, tag: `task-${t.id}` });
    }
  }
  for (const e of state.emergencies || []) {
    if ((e.status === 'مفتوح' || e.status === 'يحتاج إعادة جدولة') && e.dueDate >= todayE && e.dueDate <= todayE + 14) {
      items.push({ date: e.dueDate, kind: 'طارئ', title: e.title, tag: `em-${e.id}` });
    }
  }
  for (const d of state.debts || []) {
    if (!d.archived && d.dueDate != null && d.dueDate >= todayE && d.dueDate <= todayE + 14) {
      items.push({ date: d.dueDate, kind: 'دين', title: d.personName, tag: `debt-${d.id}` });
    }
  }
  const timed = [];
  const s = state.settings || {};
  for (let off = 0; off <= 1; off++) {
    const dayE = todayE + off;
    const dayIdx = Dates.dayIndex(dayE);
    if (s.notifyScheduleItems !== false) {
      for (const it of state.schedule || []) {
        if (!it.isActive || !it.remindEnabled || it.dayIndex !== dayIdx || it.startMin == null) continue;
        const trigger = Math.max(0, it.startMin - Math.trunc(it.remindBeforeMin ?? 10));
        timed.push({ at: dayE * 1440 + trigger, key: `sched:${it.id}:${dayE}`, title: 'تذكير ببند في جدولك', body: `${Dates.formatTime(it.startMin)} — ${it.title}`, url: './#/calendar' });
      }
    }
    if (s.notifyTaskItems !== false) {
      for (const t of state.tasks || []) {
        if (t.status === 'مكتمل' || t.status === 'ملغى') continue;
        if (t.dueDate !== dayE || t.dueTime == null || !t.reminderEnabled) continue;
        if (t.autoSource && String(t.autoSource).startsWith('schedule:')) continue;
        const trigger = Math.max(0, t.dueTime - Math.trunc(t.reminderMinutes ?? 15));
        timed.push({ at: dayE * 1440 + trigger, key: `task:${t.id}:${dayE}`, title: 'تذكير بمهمة', body: `${Dates.formatTime(t.dueTime)} — ${t.title}`, url: './#/tasks' });
      }
    }
  }
  try {
    const cache = await caches.open(REMINDER_CACHE);
    await cache.put(new Request(REMINDER_URL), new Response(JSON.stringify({ savedAt: Date.now(), items, timed }), {
      headers: { 'content-type': 'application/json' }
    }));
    return true;
  } catch (e) {
    console.warn('تعذر حفظ لقطة التذكيرات', e);
    return false;
  }
}

let lastSnapshotAt = 0;

/** يحدّ من كتابة اللقطة عند كل تعديل */
export function syncReminderSnapshotThrottled(state) {
  const t = Date.now();
  if (t - lastSnapshotAt < 30000) return;
  lastSnapshotAt = t;
  syncReminderSnapshot(state);
}

/** تسجيل المزامنة الدورية إن دعمها المتصفح (كروم/أندرويد بعد التثبيت غالبًا) */
export async function registerPeriodicSync() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return false;
    await reg.periodicSync.register('mazkirati-reminders', { minInterval: 6 * 60 * 60 * 1000 });
    return true;
  } catch (e) {
    return false;
  }
}

export async function unregisterPeriodicSync() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if ('periodicSync' in reg) await reg.periodicSync.unregister('mazkirati-reminders');
  } catch (e) {
    // تجاهل
  }
}
