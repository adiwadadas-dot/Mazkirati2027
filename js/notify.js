// notify.js — تذكيرات محلية عبر إشعارات المتصفح.
// لا يوجد خادم دفع: الإشعارات تعمل والتطبيق مفتوح، أو في الخلفية إذا دعم المتصفح
// «المزامنة الدورية» (Periodic Background Sync) بعد تثبيت التطبيق.
import { Dates, Money } from './core.js';
import { debtStats } from './calc.js';

export const REMINDER_CACHE = 'mazkirati-reminders';
export const REMINDER_URL = './reminders.json';
const SHOWN_KEY = 'mazkirati2027.notified';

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
export async function showAppNotification(title, body, tag = 'mazkirati') {
  if (notificationPermission() !== 'granted') return false;
  const options = {
    body,
    tag,
    lang: 'ar',
    dir: 'rtl',
    icon: './icons/icon-192.png',
    badge: './icons/favicon-32.png',
    data: { url: './#/home' }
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
 * التذكيرات المستحقة في يوم معيّن (دالة نقية قابلة للاختبار).
 * تعيد [{ tag, title, body }]
 */
export function dueReminders(state, todayE) {
  const out = [];
  const openTasks = (state.tasks || []).filter(t => t.status !== 'مكتمل' && t.status !== 'ملغى');
  const todayTasks = openTasks.filter(t => t.dueDate === todayE);
  const lateTasks = openTasks.filter(t => t.dueDate < todayE);
  if (todayTasks.length) {
    out.push({ tag: 'tasks-today', title: `مهام اليوم (${todayTasks.length})`, body: todayTasks.slice(0, 3).map(t => t.title).join(' • ') });
  }
  if (lateTasks.length) {
    out.push({ tag: 'tasks-late', title: `مهام متأخرة (${lateTasks.length})`, body: lateTasks.slice(0, 3).map(t => t.title).join(' • ') });
  }
  const em = (state.emergencies || []).filter(e => (e.status === 'مفتوح' || e.status === 'يحتاج إعادة جدولة') && e.dueDate <= todayE);
  if (em.length) {
    out.push({ tag: 'emergencies', title: `أعمال طارئة (${em.length})`, body: em.slice(0, 3).map(e => e.title).join(' • ') });
  }
  const alertDays = state.settings?.debtAlertDays ?? 3;
  const debts = (state.debts || [])
    .map(d => debtStats(d, state.debtPayments || [], todayE, alertDays))
    .filter(s => s.remaining > 0 && (s.overdue || s.dueSoon));
  if (debts.length) {
    out.push({
      tag: 'debts',
      title: `ديون تحتاج انتباهك (${debts.length})`,
      body: debts.slice(0, 3).map(s => `${s.debt.personName}: ${Money.format(s.remaining)}`).join(' • ')
    });
  }
  return out;
}

/** يرسل تذكيرات اليوم مرة واحدة فقط (يُحفظ اليوم المرسل في localStorage) */
export async function maybeNotify(state, now = new Date()) {
  if (!state.settings?.notificationsEnabled || notificationPermission() !== 'granted') return [];
  const todayE = Dates.todayEpoch(now);
  if (Dates.nowMinutes(now) < (state.settings.notifyTimeMin ?? 20 * 60)) return [];
  let shown = {};
  try {
    shown = JSON.parse(localStorage.getItem(SHOWN_KEY) || '{}');
  } catch (e) {
    shown = {};
  }
  if (shown.day === todayE) return [];
  const items = dueReminders(state, todayE);
  for (const item of items) await showAppNotification(item.title, item.body, item.tag);
  localStorage.setItem(SHOWN_KEY, JSON.stringify({ day: todayE }));
  return items;
}

/** لقطة بالأعمال القادمة (14 يومًا) يقرأها عامل الخدمة في المزامنة الدورية */
export async function syncReminderSnapshot(state) {
  if (typeof caches === 'undefined') return false;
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
  try {
    const cache = await caches.open(REMINDER_CACHE);
    await cache.put(new Request(REMINDER_URL), new Response(JSON.stringify({ savedAt: Date.now(), items }), {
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
    await reg.periodicSync.register('mazkirati-reminders', { minInterval: 12 * 60 * 60 * 1000 });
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
