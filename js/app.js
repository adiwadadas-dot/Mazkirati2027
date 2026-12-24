// app.js — تطبيق الويب «مذكرتي 2027»: التوجيه، الشاشات، النوافذ، والأحداث.
// يعمل بلا خادم: كل البيانات تُحفظ محليًا في هذا المتصفح (localStorage).
import {
  APP_NAME, APP_VERSION, MONTHS, DAYS_AR, DAYS_SHORT, PRIORITIES, PERIODS,
  INCOME_TYPES, EXPENSE_TYPES, SCOPES, PAYMENT_METHODS, SAFETY_VALVE_OPTIONS, GOAL_FIELDS,
  GOAL_STATUSES, TASK_STATUSES, TASK_PERIODS, EMERGENCY_TYPES, URGENCIES, EMERGENCY_STATUSES,
  DEBT_DIRECTIONS, DEBT_TYPES, PRODUCT_CATEGORIES, OPERATION_TYPES, NOTE_CATEGORIES, NOTE_LINK_TYPES,
  Dates, Money, fmtMinutes, fromEpochDay, toEpochDay, daysInMonth, isoDate, parseISODate,
  hmString, parseHM, clamp, setNumeralStyle, Hijri
} from './core.js';
import { createStore } from './store.js';
import * as C from './calc.js';
import { PlanReference, SeedData } from './seed.js';
import {
  esc, attr, icon, toast, openSheet, closeSheet, confirmSheet, badge, progressBar,
  emptyState, options as opts, statusTone
} from './ui.js';
import {
  notificationsSupported, notificationPermission, requestNotificationPermission,
  showAppNotification, maybeNotify, syncReminderSnapshot, syncReminderSnapshotThrottled,
  registerPeriodicSync, unregisterPeriodicSync
} from './notify.js';
import { buildPrintDocument } from './print.js';
import { encryptBackup, decryptBackup, isEncryptedEnvelope } from './crypto.js';
import {
  pinEnabled, readPinRecord, writePinRecord, createPinRecord, verifyPinRecord,
  markSessionUnlocked, clearSessionUnlocked, shouldShowLock, validPinFormat
} from './lock.js';
import { normalizeSyncConfig, validSyncConfig, pushToCloud, pullFromCloud } from './sync.js';
import { saveAutoBackup, listAutoBackups, readAutoBackup, AUTO_MAX_DAYS } from './backup.js';

// ------------------------------ الحالة ------------------------------
const store = createStore();
let state = store.state;
let TODAY = Dates.todayEpoch();

store.subscribe(s => {
  state = s;
  render();
  syncReminderSnapshotThrottled(state);
  queueAutoBackup();
  queueAutoSyncPush();
});

const view = {
  route: 'home',
  taskFilter: 'open',
  taskQuery: '',
  taskPeriod: 'الكل',
  calYm: null,
  calDay: null,
  financeScope: 'الكل',
  financeYm: null,
  financeKind: 'الكل',
  financeQuery: '',
  debtFilter: 'active',
  shopTab: 'ops',
  planTab: 'goals',
  planQuarter: 'all',
  reportTab: 'day',
  reportAnchor: null,
  noteFilter: 'الكل',
  pendingTaskDay: null
};

const NAV = [
  { route: 'home', label: 'الرئيسية', icon: 'home' },
  { route: 'tasks', label: 'المهام', icon: 'tasks' },
  { route: 'calendar', label: 'التقويم', icon: 'calendar' },
  { route: 'finance', label: 'المال', icon: 'money' },
  { route: 'more', label: 'المزيد', icon: 'more' }
];

const MORE_ROUTES = ['debts', 'shop', 'habits', 'emergency', 'notes', 'reports', 'plan', 'settings'];

const ROUTE_TITLES = {
  home: 'الرئيسية', tasks: 'المهام', calendar: 'التقويم والبرنامج', finance: 'المال',
  debts: 'الديون', shop: 'المحل والمخزون', habits: 'العادات', emergency: 'الطوارئ',
  notes: 'الملاحظات', reports: 'التقارير', plan: 'الخطة السنوية', more: 'المزيد', settings: 'الإعدادات'
};

// ------------------------------ المظهر ------------------------------
const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function resolvedTheme() {
  const mode = state.settings?.themeMode || 'system';
  if (mode === 'light' || mode === 'dark') return mode;
  return darkMedia.matches ? 'dark' : 'light';
}

function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#06251B' : '#0B3D2E');
}

darkMedia.addEventListener?.('change', () => {
  if ((state.settings?.themeMode || 'system') === 'system') applyTheme();
});

// ------------------------------ الهيكل والتوجيه ------------------------------
function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0];
  const route = raw.split('/')[0] || 'home';
  return ROUTE_TITLES[route] ? route : 'home';
}

function render() {
  TODAY = Dates.todayEpoch();
  setNumeralStyle(state.settings?.numeralStyle || 'latin');
  applyTheme();
  const route = currentRoute();
  if (route !== view.route) {
    view.route = route;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  renderAppbar();
  renderNav();
  renderFab();
  const host = document.getElementById('view');
  host.innerHTML = (ROUTES[view.route] || viewHome)();
}

function renderAppbar() {
  const bar = document.getElementById('appbar');
  const isHome = view.route === 'home';
  const subtitle = isHome
    ? `${Dates.greeting()} • ${Dates.formatFull(TODAY)}`
    : ROUTE_TITLES[view.route];
  bar.innerHTML = `
    <img class="appbar-logo" src="./icons/icon-192.png" alt="" width="42" height="42">
    <div class="appbar-titles">
      <div class="appbar-title">${esc(APP_NAME)}</div>
      <div class="appbar-sub">${esc(subtitle)}</div>
    </div>
    ${pinEnabled() ? `<button type="button" class="appbar-btn" data-action="lock-now" aria-label="قفل التطبيق">${icon('lock')}<span>قفل</span></button>` : ''}
    ${isStandalone() ? '' : `<button type="button" class="appbar-btn" data-action="install">${icon('install')}<span>تثبيت</span></button>`}
  `;
}

function renderNav() {
  const group = MORE_ROUTES.includes(view.route) ? 'more' : view.route;
  document.getElementById('bottomnav').innerHTML = `
    <div class="bottom-nav-inner">
      ${NAV.map(n => `
        <a class="nav-item ${group === n.route ? 'active' : ''}" href="#/${n.route}" ${group === n.route ? 'aria-current="page"' : ''}>
          ${icon(n.icon)}<span>${n.label}</span>
        </a>`).join('')}
    </div>`;
}

function fabConfig() {
  switch (view.route) {
    case 'home': return { action: 'quick-new', label: 'إضافة سريعة' };
    case 'tasks': case 'calendar': return { action: 'task-new', label: 'مهمة جديدة' };
    case 'finance': return { action: 'tx-new', label: 'معاملة جديدة' };
    case 'debts': return { action: 'debt-new', label: 'دين جديد' };
    case 'habits': return { action: 'habit-new', label: 'عادة جديدة' };
    case 'emergency': return { action: 'emergency-new', label: 'عمل طارئ' };
    case 'notes': return { action: 'note-new', label: 'ملاحظة جديدة' };
    case 'plan': return { action: 'goal-new', label: 'هدف جديد' };
    case 'shop': return view.shopTab === 'products'
      ? { action: 'product-new', label: 'منتج جديد' }
      : { action: 'op-new', label: 'عملية جديدة' };
    default: return null;
  }
}

function renderFab() {
  const fab = document.getElementById('fab');
  const cfg = fabConfig();
  if (!cfg) {
    fab.hidden = true;
    fab.innerHTML = '';
    return;
  }
  fab.hidden = false;
  fab.dataset.action = cfg.action;
  fab.setAttribute('aria-label', cfg.label);
  fab.title = cfg.label;
  fab.innerHTML = icon('plus');
}

// ------------------------------ أدوات العرض ------------------------------
function pageHead(title, sub = '', actions = '') {
  return `<div class="page-head">
    <div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ''}
  </div>`;
}

function card(inner, cls = '') {
  return `<section class="card ${cls}">${inner}</section>`;
}

function sectionTitle(title, extra = '') {
  return `<h2 class="section-title"><span>${esc(title)}</span>${extra ? `<span class="muted small">${extra}</span>` : ''}</h2>`;
}

function statBox(label, value, tone = '') {
  return `<div class="stat ${tone}"><div class="k">${esc(label)}</div><div class="v">${value}</div></div>`;
}

function chipBtn(label, active, action, value, extra = '') {
  return `<button type="button" class="chip ${active ? 'active' : ''} ${extra}" data-action="${action}" data-value="${attr(value)}">${esc(label)}</button>`;
}

function iconAction(name, action, id, label, tone = '') {
  return `<button type="button" class="icon-btn ${tone}" data-action="${action}" data-id="${id}" aria-label="${attr(label)}" title="${attr(label)}">${icon(name)}</button>`;
}

function prioBadge(p) {
  return badge(PRIORITIES[p - 1] || 'متوسطة', p === 1 ? 'red' : p === 2 ? 'orange' : 'green');
}

function field(label, inner, hint = '') {
  return `<div class="field"><label>${esc(label)}</label>${inner}${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</div>`;
}

function textField(name, value, label, { required = false, placeholder = '', type = 'text', hint = '' } = {}) {
  return field(label, `<input class="input" type="${type}" name="${name}" value="${attr(value ?? '')}" placeholder="${attr(placeholder)}" ${required ? 'required' : ''}>`, hint);
}

function numberField(name, value, label, { min = 0, max = null, required = false, placeholder = '' } = {}) {
  return field(label, `<input class="input" type="number" inputmode="numeric" name="${name}" value="${value ?? ''}" min="${min}" ${max != null ? `max="${max}"` : ''} placeholder="${attr(placeholder)}" ${required ? 'required' : ''}>`);
}

function moneyField(name, valueCents, label, { required = true, placeholder = 'مثال: 1250.50', value = '' } = {}) {
  const v = valueCents != null && valueCents !== '' && valueCents !== 0 ? (valueCents / 100).toFixed(2) : value;
  return field(label, `<input class="input" name="${name}" inputmode="decimal" placeholder="${attr(placeholder)}" value="${attr(v)}" ${required ? 'required' : ''}>`);
}

function dateField(name, value, label, { required = true } = {}) {
  return field(label, `<input class="input" type="date" name="${name}" value="${value ? isoDate(value) : ''}" ${required ? 'required' : ''}>`);
}

function timeField(name, value, label) {
  return field(label, `<input class="input" type="time" name="${name}" value="${value != null ? hmString(value) : ''}">`);
}

function areaField(name, value, label, rows = 3, placeholder = '') {
  return field(label, `<textarea class="input" name="${name}" rows="${rows}" placeholder="${attr(placeholder)}">${esc(value ?? '')}</textarea>`);
}

function selectField(name, label, optionsHtml) {
  return field(label, `<select class="input" name="${name}">${optionsHtml}</select>`);
}

function emptyCard({ iconName = 'info', text = 'لا توجد بيانات بعد', action = '' }) {
  return card(emptyState({ iconName, text, action }));
}

function monthRangeOfToday() {
  const p = fromEpochDay(TODAY);
  return C.monthRange(p.y, p.m);
}

// ------------------------------ الأحداث ------------------------------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  fn(el.dataset.id ? Number(el.dataset.id) : 0, el.dataset.value ?? '', el);
});

document.addEventListener('submit', e => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fn = FORMS[form.dataset.form];
  if (fn) fn(form, new FormData(form));
});

document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = CHANGES[el.dataset.change];
  if (fn) fn(el);
});

let searchTimer = 0;
const SEARCH_SPECS = {
  'task-search': { prop: 'taskQuery', id: 'task-search' },
  'finance-search': { prop: 'financeQuery', id: 'finance-search' }
};

document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]');
  if (!el) return;
  const kind = el.dataset.input;
  if (SEARCH_SPECS[kind]) {
    const spec = SEARCH_SPECS[kind];
    view[spec.prop] = el.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      render();
      const inp = document.getElementById(spec.id);
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }, 250);
  } else if (kind === 'op-preview') {
    updateOpPreview(el.closest('form'));
  } else if (kind === 'money-preview') {
    const box = el.closest('form')?.querySelector('[data-money-preview]');
    if (!box) return;
    const raw = el.value.trim();
    if (!raw) {
      box.textContent = '';
      return;
    }
    const parsed = Money.parse(raw);
    if (parsed == null) {
      box.textContent = 'مبلغ غير صالح: أكبر من صفر، ومنزلتان عشريتان كحد أقصى';
      box.style.color = 'var(--error)';
    } else {
      box.textContent = `سيُحفظ: ${Money.format(parsed)}`;
      box.style.color = 'var(--success)';
    }
  }
});

window.addEventListener('hashchange', () => {
  if (!document.documentElement.classList.contains('app-locked')) render();
});

// ------------------------------ التثبيت وعامل الخدمة ------------------------------
let deferredPrompt = null;

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  toast('تم تثبيت التطبيق على جهازك', 'ok');
});

async function doInstall() {
  if (isStandalone()) {
    toast('التطبيق يعمل أصلًا كنافذة مستقلة');
    return;
  }
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    toast(choice.outcome === 'accepted' ? 'تمت الموافقة على التثبيت' : 'أُلغي التثبيت');
    return;
  }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  openSheet({
    title: 'تثبيت التطبيق',
    body: isIOS
      ? `<p class="small">في سفاري على الآيفون/الآيباد: اضغط زر <b>المشاركة</b> (مربع بسهم للأعلى) ثم اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم «إضافة».</p>
         <p class="small muted" style="margin-top:10px">ملاحظة: على iOS لا تعمل التحديثات الخلفية للبيانات المحفوظة في الخلفية، لكن التطبيق يعمل دون اتصال بعد أول فتح.</p>`
      : `<p class="small">لتثبيت التطبيق كـ PWA:</p>
         <ul class="small" style="padding-inline-start:20px;line-height:1.9;margin-top:6px">
           <li>في كروم/إيدج على أندرويد: القائمة ⋮ ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</li>
           <li>على الكمبيوتر: أيقونة التثبيت في شريط العنوان أو القائمة ← «تثبيت».</li>
           <li>يجب فتح الموقع عبر HTTPS أو localhost حتى يتاح التثبيت والعمل دون اتصال.</li>
         </ul>`
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  if (document.documentElement.dataset.single === '1') return; // نسخة الملف الواحد لا تستخدم عامل خدمة
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            toast('تحديث جديد جاهز — أعد فتح التطبيق لتفعيله');
          }
        });
      });
    } catch (err) {
      console.warn('تعذر تسجيل عامل الخدمة', err);
    }
  });
}

function init() {
  if (shouldShowLock()) showLockScreen();
  else render();
  maybeAutoBackup(true);
  registerServiceWorker();
  maybeNotify(state);
  setInterval(() => maybeNotify(state), 60 * 1000);
}

// =====================================================================
// قفل التطبيق (PIN) والنسخ التلقائي
// =====================================================================
function showLockScreen(errorMsg = '') {
  let root = document.getElementById('lock-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'lock-root';
    document.body.appendChild(root);
  }
  root.innerHTML = `<div class="lock-screen">
    <form class="lock-card" id="lock-form" autocomplete="off">
      <div class="lock-logo">${icon('lock')}</div>
      <h1>التطبيق مقفل</h1>
      <p class="small muted">أدخل رمز PIN المكوّن من 4 إلى 8 أرقام لفتح «${esc(APP_NAME)}».</p>
      <input class="input lock-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="pin" autocomplete="current-password" required aria-label="رمز PIN" placeholder="••••">
      ${errorMsg ? `<div class="form-note warn" role="alert">${esc(errorMsg)}</div>` : ''}
      <button type="submit" class="btn block" style="margin-top:10px">فتح التطبيق</button>
    </form>
  </div>`;
  document.documentElement.classList.add('app-locked');
  const input = root.querySelector('input');
  const form = root.querySelector('form');
  if (input) setTimeout(() => input.focus(), 50);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const valid = await verifyPinRecord(readPinRecord(), String(input.value || '').trim());
      if (!valid) {
        showLockScreen('رمز PIN غير صحيح');
        return;
      }
    } catch (err) {
      showLockScreen(err.message || 'تعذر التحقق من الرمز');
      return;
    }
    markSessionUnlocked();
    root.remove();
    document.documentElement.classList.remove('app-locked');
    render();
    maybeNotify(state);
    syncReminderSnapshot(state);
  });
}

let lastAutoBackupAt = 0;
let autoBackupTimer = 0;

function maybeAutoBackup(force = false) {
  if (!state || !state.settings || state.settings.autoBackupEnabled === false) return;
  if (typeof localStorage === 'undefined') return;
  const t = Date.now();
  if (!force && t - lastAutoBackupAt < 4000) return;
  lastAutoBackupAt = t;
  saveAutoBackup(localStorage, state, isoDate(TODAY));
}

function queueAutoBackup() {
  maybeAutoBackup();
  clearTimeout(autoBackupTimer);
  autoBackupTimer = setTimeout(() => {
    autoBackupTimer = 0;
    maybeAutoBackup(true);
  }, 4500);
}

// ------------------------------ المزامنة السحابية (اختيارية) ------------------------------
const SYNC_KEY = 'mazkirati2027.sync.v1';
const SYNC_LAST_KEY = 'mazkirati2027.sync.last';
let syncPushTimer = 0;
let syncPushing = false;

function readSyncCfg() {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}') || {};
    return { ...normalizeSyncConfig(raw), autoPush: !!raw.autoPush };
  } catch (e) {
    return { url: '', id: '', pass: '', autoPush: false };
  }
}

function saveSyncCfg(cfg) {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(cfg)); } catch (e) { /* تجاهل */ }
}

function markSynced() {
  try { localStorage.setItem(SYNC_LAST_KEY, String(Date.now())); } catch (e) { /* تجاهل */ }
}

function lastSyncLabel() {
  try {
    const v = Number(localStorage.getItem(SYNC_LAST_KEY) || 0);
    return v ? Dates.timestamp(v) : 'لم يتم بعد';
  } catch (e) {
    return '';
  }
}

function queueAutoSyncPush() {
  const cfg = readSyncCfg();
  if (!cfg.autoPush || !cfg.url || !cfg.id || !cfg.pass) return;
  clearTimeout(syncPushTimer);
  syncPushTimer = setTimeout(async () => {
    if (syncPushing) return;
    syncPushing = true;
    try {
      await pushToCloud(store.exportJson(), cfg);
      markSynced();
      queueAutoSyncPush._warned = false;
      if (view.route === 'settings') render();
    } catch (e) {
      if (!queueAutoSyncPush._warned) {
        queueAutoSyncPush._warned = true;
        toast('تعذر الرفع التلقائي للسحابة — تحقق من الخادم والاتصال', 'err');
      }
    } finally {
      syncPushing = false;
    }
  }, 8000);
}

// ------------------------------ الطباعة وتصدير PDF ------------------------------
function collectPageCss() {
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) css += rule.cssText + '\n';
    } catch (e) { /* ورقة أنماط من أصل آخر: تجاهل */ }
  }
  try {
    const fontBase = new URL('./fonts/', location.href).href;
    css = css.replace(/url\((['"]?)\.\.\/fonts\//g, `url($1${fontBase}`);
  } catch (e) { /* تجاهل */ }
  return css;
}

function printCurrentView() {
  const host = document.getElementById('view');
  if (!host) return;
  const title = view.route === 'home' ? 'الملخص اليومي' : (ROUTE_TITLES[view.route] || 'تقرير');
  const subtitle = `${Dates.formatFull(TODAY)}${state.settings.hijriEnabled ? ' • ' + Hijri.format(TODAY) : ''}`;
  const doc = buildPrintDocument({
    title: `${APP_NAME} — ${title}`,
    subtitle,
    bodyHtml: host.innerHTML,
    cssText: collectPageCss(),
    generatedAtLabel: Dates.timestamp(Date.now())
  });
  const old = document.getElementById('print-frame');
  if (old) old.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  frame.srcdoc = doc;
  frame.onload = () => {
    setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (e) {
        toast('تعذر فتح نافذة الطباعة', 'err');
      }
      setTimeout(() => { if (frame.parentNode) frame.remove(); }, 60000);
    }, 250);
  };
  document.body.appendChild(frame);
  toast('اختر «حفظ كـ PDF» من نافذة الطباعة');
}

// =====================================================================
// الرئيسية
// =====================================================================
function todayTaskRow(t) {
  const done = t.status === 'مكتمل';
  return `<div class="today-task ${done ? 'done' : ''}">
    <button type="button" class="check-round ${done ? 'on' : ''}" data-action="task-toggle" data-id="${t.id}" aria-label="${done ? 'إعادة فتح' : 'إكمال'}">${icon('check')}</button>
    <div class="tt-title" data-action="task-edit" data-id="${t.id}" style="cursor:pointer">${esc(t.title)}</div>
    ${t.isFixed ? badge('ثابت', 'orange') : prioBadge(t.priority)}
  </div>`;
}

function viewHome() {
  const p = fromEpochDay(TODAY);
  const [mFrom, mTo] = C.monthRange(p.y, p.m);
  const sums = C.rangeSums(state.transactions, mFrom, mTo);
  const tasksToday = C.tasksDue(state.tasks, TODAY);
  const doneToday = tasksToday.filter(t => t.status === 'مكتمل').length;
  const overdue = C.overdueTasks(state.tasks, TODAY);
  const hToday = C.habitDoneOn(state.habits, state.habitLogs, TODAY);
  const em = C.emergencyOverview(state.emergencies, TODAY);
  const dStats = C.debtStatsAll(state.debts, state.debtPayments, TODAY, state.settings.debtAlertDays);
  const dSum = C.debtSummary(dStats);
  const valve = Dates.safetyValveSlot(state.settings.safetyValve, TODAY, Dates.nowMinutes());
  const monthGoals = state.goals.filter(g => g.month === p.m && g.year === p.y).sort((a, b) => a.priority - b.priority);
  const budget = C.budgetState(C.txSum(state.transactions, 'مصروف', mFrom, mTo, 'شخصي'), state.settings);
  const low = C.lowStock(state.products);
  const habitsToday = C.activeHabits(state.habits);
  const doneHabitIds = new Set(state.habitLogs.filter(l => l.date === TODAY && l.completed).map(l => l.habitId));

  const quick = [
    ['مهمة', 'plus', 'task-new', ''],
    ['دخل/مصروف', 'wallet', 'tx-new', 'orange'],
    ['دين', 'debt', 'debt-new', ''],
    ['محل', 'shop', 'op-new', ''],
    ['طارئ', 'alarm', 'emergency-new', 'red'],
    ['ملاحظة', 'notes', 'note-new', ''],
    ['مراجعة اليوم', 'check', 'review-today', 'orange'],
    ['نسخة احتياطية', 'backup', 'backup-export', '']
  ];

  const dueDebts = dStats
    .filter(s => s.remaining > 0 && (s.overdue || s.dueSoon))
    .sort((a, b) => (a.overdue === b.overdue ? 0 : a.overdue ? -1 : 1) || (a.debt.dueDate || 0) - (b.debt.dueDate || 0));

  return `
    <section class="card hero">
      <div class="tiny muted">${esc(Dates.greeting())} • ${esc(Dates.formatFull(TODAY))}</div>
      ${state.settings.hijriEnabled ? `<div class="tiny hero-hijri">${esc(Hijri.format(TODAY))}</div>` : ''}
      <h2 style="margin-top:4px;font-size:1.3rem">${esc(PlanReference.GOLDEN_RULE)}</h2>
      <div class="hero-stats">
        <div><b>${doneToday}/${tasksToday.length}</b><span>مهام اليوم</span></div>
        <div><b>${hToday.done}/${hToday.total}</b><span>عادات اليوم</span></div>
        <div><b>${em.active}</b><span>طوارئ نشطة</span></div>
      </div>
      <div class="hero-valve">${icon('alarm')}<span>صمام الأمان: ${esc(state.settings.safetyValve)} — ${esc(Dates.formatShort(valve.day))} ${esc(Dates.formatTime(valve.time))}</span></div>
    </section>

    ${sectionTitle('إضافة سريعة')}
    <div class="quick-grid">
      ${quick.map(([label, ic, action, tone]) => `
        <button type="button" class="tile ${tone}" data-action="${action}">
          ${icon(ic)}<span>${esc(label)}</span>
        </button>`).join('')}
    </div>

    ${sectionTitle('ملخص الشهر', `<a href="#/finance">التفاصيل</a>`)}
    <div class="grid-3">
      ${statBox('دخل الشهر', Money.format(sums.incTotal), 'green')}
      ${statBox('مصروف الشهر', Money.format(sums.expTotal), 'orange')}
      ${statBox('الصافي', Money.format(sums.netTotal), sums.netTotal >= 0 ? 'green' : 'red')}
    </div>

    ${budget.enabled ? `
      <section class="card ${budget.reached ? 'danger-zone' : ''}" style="margin-top:10px">
        <div class="row between" style="margin-bottom:6px">
          <span class="bold small">ميزانية المصروف الشخصي</span>
          <span class="small ${budget.reached ? 'bold' : 'muted'}" style="color:${budget.reached ? 'var(--error)' : ''}">${budget.pct}% من ${Money.format(budget.amount)}</span>
        </div>
        ${progressBar(budget.pct, budget.reached ? 'red' : budget.pct >= budget.percent ? 'orange' : '')}
        <div class="tiny muted" style="margin-top:5px">صُرف ${Money.format(budget.spent)} هذا الشهر${budget.reached ? ' — تجاوزت حد التنبيه!' : ''}</div>
      </section>` : ''}

    ${sectionTitle('مهام اليوم', `<a href="#/tasks">كل المهام</a>`)}
    ${card(`
      ${tasksToday.length ? tasksToday.slice(0, 6).map(todayTaskRow).join('') : `<p class="muted small">لا مهام مستحقة اليوم.</p>`}
      ${overdue.length ? `<div class="banner warn" style="margin:10px 0 0">${icon('warning')}<span>لديك ${overdue.length} مهمة متأخرة: أكملها أو أجرها بسبب مكتوب.</span></div>` : ''}
    `)}

    ${habitsToday.length ? `
      ${sectionTitle('عادات اليوم', `<a href="#/habits">كل العادات</a>`)}
      ${card(`<div class="row wrap">
        ${habitsToday.map(h => `
          <button type="button" class="habit-pill ${doneHabitIds.has(h.id) ? 'on' : ''}" data-action="habit-toggle" data-id="${h.id}">
            ${icon(doneHabitIds.has(h.id) ? 'check' : 'heart')}<span>${esc(h.title)}</span>
          </button>`).join('')}
      </div>`)}
    ` : ''}

    ${dueDebts.length ? `
      ${sectionTitle('ديون تحتاج انتباهك', `<a href="#/debts">الديون</a>`)}
      ${card(dueDebts.slice(0, 3).map(s => `
        <div class="kpi-line">
          <span class="k">${esc(s.debt.personName)} ${s.overdue ? badge('متأخر', 'red') : badge('قريب', 'orange')}</span>
          <span class="v">${Money.format(s.remaining)}</span>
        </div>`).join('') + `
        <div class="tiny muted" style="margin-top:6px">عليك: ${Money.format(dSum.onMe)} • لك: ${Money.format(dSum.forMe)}</div>`)}
    ` : ''}

    ${low.length ? `
      ${sectionTitle('سلع قاربت على النفاد', `<a href="#/shop">المخزون</a>`)}
      ${card(low.slice(0, 4).map(pr => `
        <div class="kpi-line">
          <span class="k">${esc(pr.name)}</span>
          <span class="v neg">${pr.stockQty} متبقية</span>
        </div>`).join(''))}
    ` : ''}

    ${monthGoals.length ? `
      ${sectionTitle(`أولويات ${MONTHS[p.m - 1]}`, `<a href="#/plan">الخطة</a>`)}
      ${card(monthGoals.map(g => `
        <div class="goal-item">
          <div class="g-title">${esc(g.title)}</div>
          <div class="g-meta">${badge(g.field, 'gray')} ${badge(g.status, statusTone(g.status))} <span>أولوية ${g.priority}</span></div>
          ${progressBar(g.progress)}
        </div>`).join(''))}
    ` : ''}
  `;
}

// =====================================================================
// المهام
// =====================================================================
function taskRow(t) {
  const done = t.status === 'مكتمل';
  const cancelled = t.status === 'ملغى';
  const overdue = !done && !cancelled && t.dueDate < TODAY;
  return `<div class="list-item ${done ? 'done' : ''} ${overdue ? 'overdue' : ''}">
    <button type="button" class="check-round ${done ? 'on' : ''}" data-action="task-toggle" data-id="${t.id}" aria-label="${done ? 'إعادة فتح' : 'إكمال'}">${icon('check')}</button>
    <div class="li-main">
      <div class="li-title" data-action="task-edit" data-id="${t.id}" style="cursor:pointer">${esc(t.title)}</div>
      ${t.description ? `<div class="li-desc">${esc(t.description)}</div>` : ''}
      <div class="li-sub">
        <span class="prio-dot p${t.priority}"></span>
        <span>${esc(PRIORITIES[t.priority - 1] || '')}</span>
        <span>•</span>
        <span>${esc(Dates.formatShort(t.dueDate))}</span>
        ${t.dueTime != null ? `<span>${esc(Dates.formatTime(t.dueTime))}</span>` : ''}
        ${overdue ? badge('متأخرة', 'red') : ''}
        ${t.reminderEnabled && t.dueTime != null ? badge('تذكير', 'gray') : ''}
        ${t.autoSource ? badge('من الجدول', 'blue') : ''}
        ${t.isFixed ? badge('ثابتة', 'orange') : ''}
        ${t.status === 'قيد التنفيذ' ? badge('قيد التنفيذ', 'blue') : ''}
        ${t.status === 'مؤجل' ? badge('مؤجلة', 'orange') : ''}
        ${t.postponeCount ? badge(`أُجلت ${t.postponeCount}`, 'gray') : ''}
        ${t.period !== 'غير محدد' ? badge(t.period, 'gray') : ''}
      </div>
    </div>
    <div class="li-actions">
      ${!done && !cancelled ? iconAction('clock', 'task-postpone', t.id, 'تأجيل') : ''}
      ${iconAction('edit', 'task-edit', t.id, 'تعديل')}
      ${iconAction('trash', 'task-delete', t.id, 'حذف', 'danger')}
    </div>
  </div>`;
}

function taskGroupOf(t) {
  if (t.status === 'مكتمل' || t.status === 'ملغى') return 'done';
  if (t.dueDate < TODAY) return 'overdue';
  if (t.dueDate === TODAY) return 'today';
  if (t.dueDate <= TODAY + 6) return 'week';
  return 'later';
}

function viewTasks() {
  const filters = [['open', 'مفتوحة'], ['today', 'اليوم'], ['overdue', 'متأخرة'], ['done', 'مكتملة'], ['postponed', 'مؤجلة'], ['all', 'الكل']];
  let list = [...state.tasks];
  if (view.taskFilter === 'open') list = list.filter(t => t.status !== 'مكتمل' && t.status !== 'ملغى');
  else if (view.taskFilter === 'today') list = list.filter(t => t.dueDate === TODAY);
  else if (view.taskFilter === 'overdue') list = list.filter(t => t.status !== 'مكتمل' && t.status !== 'ملغى' && t.dueDate < TODAY);
  else if (view.taskFilter === 'done') list = list.filter(t => t.status === 'مكتمل');
  else if (view.taskFilter === 'postponed') list = list.filter(t => (t.postponeCount || 0) > 0);
  if (view.taskPeriod !== 'الكل') list = list.filter(t => t.period === view.taskPeriod);
  const q = view.taskQuery.trim();
  if (q) list = list.filter(t => `${t.title} ${t.description || ''} ${t.notes || ''}`.includes(q));
  list.sort((a, b) => a.dueDate - b.dueDate || a.priority - b.priority || a.id - b.id);

  const open = state.tasks.filter(t => t.status !== 'مكتمل' && t.status !== 'ملغى').length;
  const done = state.tasks.filter(t => t.status === 'مكتمل').length;
  const overdue = C.overdueTasks(state.tasks, TODAY).length;
  const postponed = state.tasks.filter(t => (t.postponeCount || 0) > 0).length;

  let listHtml;
  if (list.length && !q && (view.taskFilter === 'open' || view.taskFilter === 'all')) {
    const defs = [
      ['overdue', 'متأخرة', 'red'],
      ['today', 'اليوم', 'green'],
      ['week', 'هذا الأسبوع', 'orange'],
      ['later', 'لاحقًا', 'gray'],
      ['done', 'مكتملة / ملغاة', 'gray']
    ];
    const groups = new Map(defs.map(([key]) => [key, []]));
    for (const t of list) groups.get(taskGroupOf(t)).push(t);
    listHtml = defs.filter(([key]) => groups.get(key).length).map(([key, label]) => {
      const items = groups.get(key).sort((a, b) => a.dueDate - b.dueDate || a.priority - b.priority || a.id - b.id);
      return sectionTitle(label, `${items.length}`) + card(items.map(taskRow).join(''), 'tight');
    }).join('');
  } else {
    listHtml = list.length
      ? card(list.map(taskRow).join(''), 'tight')
      : emptyCard({
        iconName: 'tasks',
        text: q ? 'لا نتائج للبحث' : 'لا توجد مهام في هذا التصنيف',
        action: `<button type="button" class="btn small" data-action="task-new">${icon('plus')} مهمة جديدة</button>`
      });
  }

  return pageHead('المهام', `${open} مفتوحة • ${overdue} متأخرة • ${done} مكتملة • ${postponed} مؤجلة`)
    + `<div class="field" style="margin-bottom:8px">
        <input class="input" id="task-search" data-input="task-search" value="${attr(view.taskQuery)}" placeholder="بحث في المهام..." aria-label="بحث في المهام">
      </div>`
    + `<div class="chips">${filters.map(([v, l]) => chipBtn(l, view.taskFilter === v, 'task-filter', v)).join('')}</div>`
    + `<div class="chips">${['الكل', ...PERIODS].map(pd => chipBtn(pd === 'الكل' ? 'كل الفترات' : pd, view.taskPeriod === pd, 'task-period', pd, 'small')).join('')}</div>`
    + listHtml;
}

// =====================================================================
// التقويم والبرنامج الأسبوعي
// =====================================================================
function viewCalendar() {
  const sel = view.calDay ?? TODAY;
  const p = fromEpochDay(sel);
  const ym = view.calYm ?? `${p.y}-${String(p.m).padStart(2, '0')}`;
  const mp = C.parseYm(ym) || { year: p.y, month: p.m };
  const first = toEpochDay(mp.year, mp.month, 1);
  const total = daysInMonth(mp.year, mp.month);
  const lead = Dates.dayIndex(first);
  const hijriFirst = Hijri.monthLabel(first);
  const hijriLast = Hijri.monthLabel(first + total - 1);
  const hijriTitle = hijriFirst === hijriLast ? hijriFirst : `${hijriFirst} – ${hijriLast}`;

  const taskCount = new Map();
  for (const t of state.tasks) if (t.status !== 'ملغى') taskCount.set(t.dueDate, (taskCount.get(t.dueDate) || 0) + 1);
  const emCount = new Map();
  for (const e of state.emergencies) if (e.status !== 'ملغى') emCount.set(e.dueDate, (emCount.get(e.dueDate) || 0) + 1);
  const debtCount = new Map();
  for (const d of state.debts) if (!d.archived && d.dueDate != null) debtCount.set(d.dueDate, (debtCount.get(d.dueDate) || 0) + 1);

  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div></div>';
  for (let d = 1; d <= total; d++) {
    const e = first + d - 1;
    const dots = (taskCount.get(e) ? '<i></i>' : '') + (emCount.get(e) ? '<i class="o"></i>' : '') + (debtCount.get(e) ? '<i class="r"></i>' : '');
    cells += `<button type="button" class="cal-day ${e === TODAY ? 'today' : ''} ${e === sel ? 'selected' : ''} ${Dates.dayIndex(e) === 6 ? 'friday' : ''}" data-action="cal-day" data-id="${e}" aria-label="${attr(Dates.formatFull(e))}">
      <span class="cd-g">${d}</span>
      ${state.settings.hijriEnabled ? `<span class="cd-h">${Hijri.dayNumber(e)}</span>` : ''}
      <span class="dots">${dots}</span>
    </button>`;
  }
  const trailing = (7 - ((lead + total) % 7)) % 7;
  for (let i = 0; i < trailing; i++) cells += '<div></div>';

  const dayTasks = state.tasks.filter(t => t.dueDate === sel).sort((a, b) => (a.status === 'مكتمل') - (b.status === 'مكتمل') || a.priority - b.priority || a.id - b.id);
  const dayEm = state.emergencies.filter(e => e.dueDate === sel && e.status !== 'ملغى');
  const dayDebts = state.debts.filter(d => d.dueDate === sel && !d.archived);
  const review = state.reviews.find(r => r.date === sel);
  const sched = state.schedule.filter(s => s.dayIndex === Dates.dayIndex(sel) && s.isActive).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const goalTitleOf = id => (state.goals.find(g => g.id === id) || {}).title || '';
  const nowMin = Dates.nowMinutes();

  return pageHead('التقويم', `${state.tasks.length} مهمة • ${state.emergencies.length} عمل طارئ`)
    + card(`
      <div class="cal-head">
        <button type="button" class="icon-btn" data-action="cal-nav" data-value="-1" aria-label="الشهر السابق"><span style="display:inline-block;transform:rotate(180deg)">${icon('chevron')}</span></button>
        <div class="cal-title">${esc(Dates.formatMonthYear(mp.year, mp.month))}</div>
        <button type="button" class="icon-btn" data-action="cal-nav" data-value="1" aria-label="الشهر التالي">${icon('chevron')}</button>
        <button type="button" class="btn small ghost" data-action="cal-today">اليوم</button>
      </div>
      ${state.settings.hijriEnabled ? `<div class="hijri-line">${icon('moon')} ${esc(hijriTitle)}</div>` : ''}
      <div class="cal-grid">
        ${DAYS_SHORT.map(d => `<div class="cal-dow">${esc(d)}</div>`).join('')}
        ${cells}
      </div>
      <div class="row wrap tiny muted" style="margin-top:8px;gap:12px">
        <span class="row" style="gap:4px"><i style="width:6px;height:6px;border-radius:50%;background:var(--primary);display:inline-block"></i> مهام</span>
        <span class="row" style="gap:4px"><i style="width:6px;height:6px;border-radius:50%;background:var(--secondary);display:inline-block"></i> طوارئ</span>
        <span class="row" style="gap:4px"><i style="width:6px;height:6px;border-radius:50%;background:var(--error);display:inline-block"></i> ديون</span>
      </div>
    `)
    + sectionTitle(Dates.formatFull(sel), `<button type="button" class="btn small ghost" data-action="task-new" data-value="${sel}">+ مهمة</button>`)
    + card(`
      ${state.settings.hijriEnabled ? `<div class="hijri-line" style="text-align:right;margin:0 0 6px">${icon('moon')} ${esc(Hijri.format(sel))}</div>` : ''}
      ${dayTasks.length ? dayTasks.map(taskRow).join('') : `<p class="muted small">لا مهام في هذا اليوم.</p>`}
      ${dayEm.length ? `<div style="margin-top:8px">${dayEm.map(e => `<div class="kpi-line"><span class="k">${icon('alarm')} ${esc(e.title)}</span><span class="v">${esc(e.status)}</span></div>`).join('')}</div>` : ''}
      ${dayDebts.length ? `<div style="margin-top:8px">${dayDebts.map(d => `<div class="kpi-line"><span class="k">${icon('debt')} ${esc(d.personName)}</span><span class="v">${Money.format(d.originalAmount)}</span></div>`).join('')}</div>` : ''}
      <div style="margin-top:10px;border-top:1px solid var(--outline-variant);padding-top:10px">
        <div class="row between">
          <span class="bold small">مراجعة اليوم</span>
          <button type="button" class="btn small ghost" data-action="review-edit" data-id="${sel}">${review ? 'تعديل' : 'كتابة'}</button>
        </div>
        ${review ? `
          <div class="tiny" style="margin-top:6px;line-height:1.8">
            ${review.hadEmergencies ? `<div><b>أعمال مستجدة:</b> ${esc(review.impactNote || 'نعم')}</div>` : '<div><b>أعمال مستجدة:</b> لا</div>'}
            ${review.win ? `<div><b>أفضل إنجاز:</b> ${esc(review.win)}</div>` : ''}
            ${review.lesson ? `<div><b>الدرس:</b> ${esc(review.lesson)}</div>` : ''}
            ${review.tomorrowFocus ? `<div><b>تركيز الغد:</b> ${esc(review.tomorrowFocus)}</div>` : ''}
          </div>` : '<div class="tiny muted" style="margin-top:4px">لم تُكتب مراجعة لهذا اليوم بعد.</div>'}
      </div>
    `)
    + sectionTitle('برنامج هذا اليوم', `<button type="button" class="btn small ghost" data-action="schedule-new" data-value="${Dates.dayIndex(sel)}">+ بند</button>`)
    + card(sched.length ? sched.map(s => {
      const isNow = sel === TODAY && nowMin >= s.startMin && nowMin < s.endMin;
      return `<div class="sched-period ${isNow ? 'now' : ''}">
        <div class="sp-time">${esc(Dates.formatTime(s.startMin))}<br>${esc(Dates.formatTime(s.endMin))}</div>
        <div class="sp-title">
          <span class="sp-period">${esc(s.period)} ${s.isFixed ? badge('ثابت محمي', 'orange') : ''} ${isNow ? badge('الآن', 'green') : ''}</span>
          ${esc(s.title)}
          <div class="row wrap" style="gap:4px;margin:2px 0">
            ${s.goalId ? badge(`هدف: ${goalTitleOf(s.goalId)}`, 'blue') : ''}
            ${s.autoTask ? badge('مهمة تلقائية', 'green') : ''}
            ${s.remindEnabled ? badge(`تذكير قبل ${s.remindBeforeMin ?? 10} د`, 'gray') : ''}
          </div>
          <div class="tiny muted">${esc(s.description || '')}</div>
        </div>
        <div class="sp-actions">
          ${iconAction('edit', 'schedule-edit', s.id, 'تعديل البند')}
          ${iconAction('trash', 'schedule-delete', s.id, 'حذف البند', 'danger')}
        </div>
      </div>`;
    }).join('') : '<p class="muted small">لا فترات مبرمجة.</p>')
    + sectionTitle('الجدول الأسبوعي المتوازن', 'قابل للتعديل')
    + card(DAYS_AR.map((name, idx) => {
      const items = state.schedule.filter(s => s.dayIndex === idx).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      const isToday = idx === Dates.dayIndex(TODAY);
      return `<details class="schedule-day" ${isToday ? 'open' : ''}>
        <summary>
          ${esc(name)} ${isToday ? badge('اليوم', 'green') : ''} <span class="badge gray">${items.length}</span>
          <span class="chev">${icon('chevron')}</span>
        </summary>
        ${items.map(s => `
          <div class="sched-period ${s.isActive ? '' : 'inactive'}">
            <div class="sp-time">${esc(Dates.formatTime(s.startMin))}–${esc(Dates.formatTime(s.endMin))}</div>
            <div class="sp-title"><span class="sp-period">${esc(s.period)} ${s.isFixed ? badge('ثابت', 'orange') : ''} ${s.isActive ? '' : badge('موقوف', 'gray')} ${s.autoTask ? badge('مهمة تلقائية', 'green') : ''} ${s.goalId ? badge(`هدف: ${goalTitleOf(s.goalId)}`, 'blue') : ''} ${s.remindEnabled ? badge('تذكير', 'gray') : ''}</span>${esc(s.title)}</div>
            <div class="sp-actions">
              ${iconAction('edit', 'schedule-edit', s.id, 'تعديل البند')}
            </div>
          </div>`).join('')}
        <button type="button" class="btn small ghost block" data-action="schedule-new" data-value="${idx}" style="margin:6px 0 2px">${icon('plus')} بند جديد لهذا اليوم</button>
      </details>`;
    }).join(''));
}

// =====================================================================
// المال
// =====================================================================
function txRow(t) {
  const linked = t.linkedPaymentId != null;
  return `<div class="list-item">
    <div class="li-main">
      <div class="li-title" data-action="tx-edit" data-id="${t.id}" style="cursor:pointer">
        ${esc(t.category)}
        <span class="badge ${t.kind === 'دخل' ? 'green' : 'red'}">${esc(t.kind)}</span>
        ${linked ? `<span class="badge blue">${icon('lock')} مرتبطة بدين</span>` : ''}
        ${t.expenseType === 'مصروف طارئ' ? badge('طارئ', 'orange') : ''}
      </div>
      <div class="li-sub">
        <b style="color:${t.kind === 'دخل' ? 'var(--success)' : 'var(--error)'}">${t.kind === 'دخل' ? '+' : '−'}${Money.format(t.amount)}</b>
        <span>${esc(t.scope)}</span>
        <span>${esc(Dates.formatShort(t.date))}</span>
        ${t.sourceName ? `<span>• ${esc(t.sourceName)}</span>` : ''}
        ${t.note ? `<span>• ${esc(t.note)}</span>` : ''}
      </div>
    </div>
    <div class="li-actions">
      ${iconAction('edit', 'tx-edit', t.id, 'تعديل')}
      ${linked
        ? `<button type="button" class="icon-btn danger" disabled title="مرتبطة بدفعة دين">${icon('trash')}</button>`
        : iconAction('trash', 'tx-delete', t.id, 'حذف', 'danger')}
    </div>
  </div>`;
}

function barsList(items, total, tone = '') {
  if (!items.length) return '<p class="muted small">لا بيانات.</p>';
  return `<div class="bars">${items.map(x => {
    const pct = total > 0 ? Math.floor((x.amount * 100) / total) : 0;
    return `<div class="bar-row">
      <div class="bar-label"><b>${esc(x.name)}</b><span>${Money.format(x.amount)} • ${pct}%</span></div>
      <div class="bar-track"><i class="${tone}" style="width:${pct}%"></i></div>
    </div>`;
  }).join('')}</div>`;
}

function deltaBadge(cur, prev, goodWhenUp = true) {
  const diff = cur - prev;
  if (diff === 0) return '<span class="tiny muted">لا تغيير</span>';
  const up = diff > 0;
  const tone = up === goodWhenUp ? 'green' : 'red';
  return `<span class="badge ${tone}">${up ? '▲' : '▼'} ${Money.format(Math.abs(diff))}</span>`;
}

function viewFinance() {
  const p = fromEpochDay(TODAY);
  const ym = view.financeYm ?? `${p.y}-${String(p.m).padStart(2, '0')}`;
  const mp = C.parseYm(ym) || { year: p.y, month: p.m };
  const [from, to] = C.monthRange(mp.year, mp.month);
  const prevYm = C.shiftYm(`${mp.year}-${String(mp.month).padStart(2, '0')}`, -1);
  const prevP = C.parseYm(prevYm);
  const [prevFrom, prevTo] = C.monthRange(prevP.year, prevP.month);
  const prevSums = C.rangeSums(state.transactions, prevFrom, prevTo);
  const scope = view.financeScope === 'الكل' ? null : view.financeScope;
  const q = view.financeQuery.trim();
  const income = C.txSum(state.transactions, 'دخل', from, to, scope);
  const expense = C.txSum(state.transactions, 'مصروف', from, to, scope);
  const net = income - expense;
  const all = C.rangeSums(state.transactions, from, to);
  const list = state.transactions
    .filter(t => t.date >= from && t.date <= to && (scope == null || t.scope === scope)
      && (view.financeKind === 'الكل' || t.kind === view.financeKind)
      && (!q || `${t.category} ${t.sourceName || ''} ${t.note || ''}`.includes(q)))
    .sort((a, b) => b.date - a.date || b.id - a.id);
  const cats = C.expensesByCategory(state.transactions, from, to, scope);
  const incs = C.incomeByType(state.transactions, from, to, scope);
  const budget = C.budgetState(C.txSum(state.transactions, 'مصروف', from, to, 'شخصي'), state.settings);
  const activeCats = state.categories.filter(c => !c.isArchived).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const budgetRemaining = Math.max(0, budget.amount - budget.spent);
  const isCurrentMonth = mp.year === p.y && mp.month === p.m;
  const daysLeft = isCurrentMonth ? daysInMonth(p.y, p.m) - p.d + 1 : null;

  return pageHead('المال', `صافي الشهر: <b style="color:${net >= 0 ? 'var(--success)' : 'var(--error)'}">${Money.format(net)}</b>`)
    + `<div class="chips">
        ${['الكل', 'شخصي', 'المحل'].map(s => chipBtn(s, view.financeScope === s, 'finance-scope', s)).join('')}
      </div>`
    + `<div class="chips">
        ${['الكل', 'دخل', 'مصروف'].map(k => chipBtn(k === 'الكل' ? 'كل الأنواع' : k, view.financeKind === k, 'finance-kind', k, 'small')).join('')}
      </div>`
    + `<div class="field" style="margin-bottom:10px">
        <input class="input" id="finance-search" data-input="finance-search" value="${attr(view.financeQuery)}" placeholder="بحث بالتصنيف أو الملاحظة..." aria-label="بحث في المعاملات">
      </div>`
    + card(`
      <div class="month-nav">
        <button type="button" class="icon-btn" data-action="finance-month" data-value="prev" aria-label="الشهر السابق"><span style="display:inline-block;transform:rotate(180deg)">${icon('chevron')}</span></button>
        <div class="mn-title">${esc(Dates.formatMonthYear(mp.year, mp.month))}</div>
        <button type="button" class="icon-btn" data-action="finance-month" data-value="next" aria-label="الشهر التالي">${icon('chevron')}</button>
        <button type="button" class="btn small ghost" data-action="finance-month" data-value="today">اليوم</button>
      </div>
      <div class="grid-3" style="margin-top:12px">
        ${statBox('الدخل', Money.format(income), 'green')}
        ${statBox('المصروف', Money.format(expense), 'orange')}
        ${statBox('الصافي', Money.format(net), net >= 0 ? 'green' : 'red')}
      </div>
      ${view.financeScope === 'الكل' ? `<div class="row wrap tiny muted" style="margin-top:8px;gap:12px">
        <span>شخصي: دخل ${Money.format(all.incP)} / مصروف ${Money.format(all.expP)}</span>
        <span>المحل: دخل ${Money.format(all.incS)} / مصروف ${Money.format(all.expS)}</span>
      </div>` : ''}
      <div class="row wrap tiny muted" style="margin-top:8px;gap:8px;align-items:center">
        <span>مقارنة بالشهر الماضي:</span>
        <span>الدخل ${deltaBadge(all.incTotal, prevSums.incTotal, true)}</span>
        <span>المصروف ${deltaBadge(all.expTotal, prevSums.expTotal, false)}</span>
      </div>
      <div class="row wrap" style="margin-top:12px;gap:8px">
        <button type="button" class="btn small" data-action="tx-new" data-value="دخل">${icon('plus')} دخل</button>
        <button type="button" class="btn small orange" data-action="tx-new" data-value="مصروف">${icon('plus')} مصروف</button>
        <button type="button" class="btn small ghost" data-action="tx-budget">الميزانية</button>
        <button type="button" class="btn small ghost" data-action="tx-categories">التصنيفات</button>
        <button type="button" class="btn small ghost" data-action="toggle-numerals" title="تبديل شكل الأرقام">${state.settings.numeralStyle === 'arabic' ? '٠١٢٣' : '0123'}</button>
      </div>
    `)
    + (budget.enabled ? card(`
        <div class="card-title">${icon('wallet')}<span>ميزانية المصروف الشخصي</span><span class="spacer"></span>
          <span class="small" style="color:${budget.reached ? 'var(--error)' : 'var(--on-surface-variant)'}">${budget.pct}%</span>
        </div>
        ${progressBar(budget.pct, budget.reached ? 'red' : budget.pct >= budget.percent ? 'orange' : '')}
        <div class="tiny muted" style="margin-top:6px">صُرف ${Money.format(budget.spent)} من ${Money.format(budget.amount)} • المتبقي ${Money.format(budgetRemaining)}${daysLeft != null ? ` • ${daysLeft} يومًا متبقيًا` : ''} • التنبيه عند ${budget.percent}%${budget.reached ? ' • تم تجاوز الحد' : ''}</div>
      `) : '')
    + (cats.length || incs.length ? card(`
        ${cats.length ? `<div class="card-title">${icon('chart')}<span>المصروف حسب التصنيف</span></div>${barsList(cats.slice(0, 8), cats.reduce((s, x) => s + x.amount, 0))}` : ''}
        ${incs.length ? `<div class="card-title" style="margin-top:16px">${icon('money')}<span>الدخل حسب النوع</span></div>${barsList(incs.slice(0, 6), incs.reduce((s, x) => s + x.amount, 0), 'orange')}` : ''}
      `) : '')
    + sectionTitle(`المعاملات (${list.length})`)
    + (list.length
      ? card(list.map(txRow).join(''), 'tight')
      : emptyCard({
        iconName: 'wallet',
        text: 'لا معاملات مالية في هذا الشهر',
        action: `<button type="button" class="btn small" data-action="tx-new">${icon('plus')} إضافة معاملة</button>`
      }))
    + (activeCats.length ? `<div class="tiny muted" style="margin-top:10px">التصنيفات المتاحة للمصروف: ${activeCats.map(c => esc(c.name)).join(' • ')}</div>` : '');
}

// =====================================================================
// الديون
// =====================================================================
function viewDebts() {
  const paymentCount = new Map();
  for (const p of state.debtPayments) paymentCount.set(p.debtId, (paymentCount.get(p.debtId) || 0) + 1);
  const stats = C.debtStatsAll(state.debts, state.debtPayments, TODAY, state.settings.debtAlertDays);
  const sum = C.debtSummary(stats);
  let list = stats;
  if (view.debtFilter === 'active') list = list.filter(s => s.remaining > 0 && !s.debt.archived);
  else if (view.debtFilter === 'paid') list = list.filter(s => s.remaining <= 0 || s.debt.archived);
  list = [...list].sort((a, b) => {
    const ra = a.remaining > 0 ? 0 : 1;
    const rb = b.remaining > 0 ? 0 : 1;
    if (ra !== rb) return ra - rb;
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    return (a.debt.dueDate ?? 999999) - (b.debt.dueDate ?? 999999) || b.debt.id - a.debt.id;
  });

  return pageHead('الديون', 'تسجيل دقيق دون احتساب مزدوج')
    + `<div class="grid-2" style="margin-bottom:10px">
        ${statBox('عليّ (مستحق عليك)', Money.format(sum.onMe), 'red')}
        ${statBox('لي (مال عند الناس)', Money.format(sum.forMe), 'green')}
        ${statBox('متأخرة', String(sum.overdueCount), sum.overdueCount ? 'red' : '')}
        ${statBox('مستحقة قريبًا', String(sum.dueSoonCount), sum.dueSoonCount ? 'orange' : '')}
      </div>`
    + `<div class="chips">
        ${chipBtn('نشطة', view.debtFilter === 'active', 'debt-filter', 'active')}
        ${chipBtn('مسددة/مؤرشفة', view.debtFilter === 'paid', 'debt-filter', 'paid')}
        ${chipBtn('الكل', view.debtFilter === 'all', 'debt-filter', 'all')}
      </div>`
    + (list.length ? list.map(s => {
      const d = s.debt;
      const pays = state.debtPayments.filter(p => p.debtId === d.id).sort((a, b) => b.date - a.date || b.id - a.id);
      return `<article class="card">
        <div class="row between" style="align-items:flex-start">
          <div class="row wrap" style="gap:6px">
            <b>${esc(d.personName)}</b>
            ${badge(d.direction, d.direction === 'عليّ' ? 'red' : 'green')}
            ${badge(d.debtType, 'gray')}
          </div>
          ${badge(s.status, statusTone(s.status))}
        </div>
        <div class="kpi-line"><span class="k">المبلغ الأصلي</span><span class="v">${Money.format(d.originalAmount)}</span></div>
        <div class="kpi-line"><span class="k">المسدد</span><span class="v pos">${Money.format(s.paid)}</span></div>
        <div class="kpi-line"><span class="k">المتبقي</span><span class="v ${s.remaining > 0 ? 'neg' : ''}">${Money.format(s.remaining)}</span></div>
        <div style="margin:8px 0 6px">${progressBar(s.ratio * 100)}</div>
        <div class="li-sub">
          <span>${icon('calendar')} ${d.dueDate != null ? esc(Dates.formatShort(d.dueDate)) : 'بدون استحقاق'}</span>
          ${s.overdue ? badge('متأخر', 'red') : s.dueSoon ? badge('مستحق قريبًا', 'orange') : ''}
          ${d.archived ? badge('مؤرشف', 'gray') : ''}
          ${d.notes ? `<span>• ${esc(d.notes)}</span>` : ''}
        </div>
        ${pays.length ? `<details class="tiny" style="margin-top:6px">
          <summary class="muted" style="cursor:pointer">الدفعات (${pays.length})</summary>
          ${pays.map(pay => `<div class="kpi-line"><span class="k">${esc(Dates.formatShort(pay.date))} • ${esc(pay.direction)}${pay.linkedTransactionId ? ' • مرتبطة بمعاملة #' + pay.linkedTransactionId : ''}${pay.note ? ' • ' + esc(pay.note) : ''}</span><span class="v">${Money.format(pay.amount)}</span></div>`).join('')}
        </details>` : ''}
        <div class="inline-actions">
          ${s.remaining > 0 ? `<button type="button" class="btn small" data-action="debt-payment" data-id="${d.id}">${icon('plus')} دفعة</button>` : ''}
          <button type="button" class="btn small ghost" data-action="debt-edit" data-id="${d.id}">تعديل</button>
          <button type="button" class="btn small ghost" data-action="debt-delete" data-id="${d.id}" ${(paymentCount.get(d.id) || 0) > 0 ? 'disabled title="له دفعات مسجلة"' : ''}>حذف</button>
        </div>
      </article>`;
    }).join('') : emptyCard({
      iconName: 'debt',
      text: 'لا ديون مسجلة في هذا التصنيف',
      action: `<button type="button" class="btn small" data-action="debt-new">${icon('plus')} إضافة دين</button>`
    }));
}

// =====================================================================
// المحل والمخزون
// =====================================================================
function viewShop() {
  const p = fromEpochDay(TODAY);
  const [from, to] = C.monthRange(p.y, p.m);
  const totals = C.shopPeriodTotals(state.shopOperations, from, to);
  const inv = C.inventoryValue(state.products);
  const low = C.lowStock(state.products);
  const products = [...state.products].sort((a, b) => (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0) || a.name.localeCompare(b.name, 'ar'));
  const ops = [...state.shopOperations].sort((a, b) => b.date - a.date || b.id - a.id);

  const opsHtml = ops.length ? ops.slice(0, 100).map(op => `
    <article class="card">
      <div class="row between" style="align-items:flex-start">
        <div class="row wrap" style="gap:6px">
          <b>${esc(op.itemName)}</b>
          ${badge(op.type, op.type === 'بيع' ? 'green' : 'blue')}
          ${op.productId ? badge('من المخزون', 'gray') : ''}
        </div>
        <span class="small muted">${esc(Dates.formatShort(op.date))}</span>
      </div>
      <div class="kpi-line"><span class="k">المبلغ</span><span class="v">${Money.format(op.totalAmount)}</span></div>
      <div class="kpi-line"><span class="k">التكلفة</span><span class="v">${Money.format(op.totalCost)}</span></div>
      <div class="kpi-line"><span class="k">الربح</span><span class="v ${op.profit >= 0 ? 'pos' : 'neg'}">${Money.format(op.profit)}</span></div>
      <div class="li-sub">
        <span>${esc(op.quantity)} × ${Money.format(op.unitPrice)}</span>
        ${op.customerName ? `<span>• ${esc(op.customerName)}</span>` : ''}
        ${op.partsNote ? `<span>• ${esc(op.partsNote)}</span>` : ''}
        ${op.note ? `<span>• ${esc(op.note)}</span>` : ''}
      </div>
      <div class="inline-actions">
        <button type="button" class="btn small ghost" data-action="op-edit" data-id="${op.id}">تعديل</button>
        <button type="button" class="btn small ghost" data-action="op-delete" data-id="${op.id}">حذف</button>
      </div>
    </article>`).join('')
    : emptyCard({
      iconName: 'shop',
      text: 'لا عمليات مسجلة بعد',
      action: `<button type="button" class="btn small" data-action="op-new">${icon('plus')} تسجيل عملية</button>`
    });

  const productsHtml = products.length ? products.map(pr => {
    const lowStock = pr.isActive && pr.stockQty <= pr.minStock;
    return `<article class="card">
      <div class="row between" style="align-items:flex-start">
        <div class="row wrap" style="gap:6px">
          <b>${esc(pr.name)}</b>
          ${badge(pr.category, 'gray')}
          ${pr.isActive ? '' : badge('مؤرشف', 'gray')}
          ${lowStock ? badge('مخزون منخفض', 'red') : ''}
        </div>
        <span class="badge ${pr.stockQty > 0 ? 'green' : 'red'}">${pr.stockQty} قطعة</span>
      </div>
      <div class="kpi-line"><span class="k">سعر البيع</span><span class="v">${Money.format(pr.salePrice)}</span></div>
      <div class="kpi-line"><span class="k">سعر التكلفة</span><span class="v">${Money.format(pr.costPrice)}</span></div>
      <div class="kpi-line"><span class="k">هامش الربح للقطعة</span><span class="v ${pr.salePrice - pr.costPrice >= 0 ? 'pos' : 'neg'}">${Money.format(pr.salePrice - pr.costPrice)}</span></div>
      <div class="li-sub">
        ${pr.sku ? `<span>رمز: ${esc(pr.sku)}</span>` : ''}
        ${pr.barcode ? `<span>باركود: ${esc(pr.barcode)}</span>` : ''}
        <span>حد التنبيه: ${pr.minStock}</span>
        ${pr.notes ? `<span>• ${esc(pr.notes)}</span>` : ''}
      </div>
      <div class="inline-actions">
        <button type="button" class="btn small ghost" data-action="product-edit" data-id="${pr.id}">تعديل</button>
        <button type="button" class="btn small ghost" data-action="product-archive" data-id="${pr.id}">${pr.isActive ? 'أرشفة' : 'إعادة تفعيل'}</button>
        <button type="button" class="btn small" data-action="op-new-product" data-id="${pr.id}">${icon('plus')} عملية</button>
      </div>
    </article>`;
  }).join('') : emptyCard({
    iconName: 'shop',
    text: 'لا منتجات في المخزون',
    action: `<button type="button" class="btn small" data-action="product-new">${icon('plus')} منتج جديد</button>`
  });

  return pageHead('المحل والمخزون', 'بيع وتصليح • لا تُنشأ معاملات مالية تلقائيًا',
      `<button type="button" class="btn small ghost" data-action="barcode-scan">${icon('search')} مسح باركود</button>`)
    + `<div class="grid-2" style="margin-bottom:10px">
        ${statBox('مبيعات الشهر', Money.format(totals.revenue), 'green')}
        ${statBox('ربح الشهر', Money.format(totals.profit), totals.profit >= 0 ? 'green' : 'red')}
        ${statBox('قيمة المخزون', Money.format(inv), '')}
        ${statBox('سلع منخفضة', String(low.length), low.length ? 'red' : '')}
      </div>`
    + `<div class="chips">
        ${chipBtn(`العمليات (${ops.length})`, view.shopTab === 'ops', 'shop-tab', 'ops')}
        ${chipBtn(`المخزون (${products.length})`, view.shopTab === 'products', 'shop-tab', 'products')}
      </div>`
    + (low.length ? `<div class="banner warn">${icon('warning')}<span>${low.length} سلعة وصلت إلى حد التنبيه أو أقل: ${low.map(x => esc(x.name)).join('، ')}</span></div>` : '')
    + (view.shopTab === 'ops' ? opsHtml : productsHtml);
}

// =====================================================================
// العادات
// =====================================================================
function viewHabits() {
  const active = C.activeHabits(state.habits);
  const inactive = state.habits.filter(h => !h.isActive);
  const [mFrom, mTo] = monthRangeOfToday();
  const mStats = C.habitStats(state.habits, state.habitLogs, mFrom, mTo);
  const pct = mStats.possible ? Math.floor((mStats.done * 100) / mStats.possible) : 0;
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(TODAY - i);

  const habitCard = h => {
    const done = C.habitDoneDates(state.habitLogs, h.id);
    const streak = C.habitStreak(done, TODAY);
    const last7 = days.filter(d => done.has(d)).length;
    const todayDone = done.has(TODAY);
    return `<article class="card">
      <div class="row between" style="align-items:flex-start">
        <div class="row wrap" style="gap:6px"><b>${esc(h.title)}</b>${h.isFixed ? badge('ثابتة', 'orange') : ''}</div>
        <div class="row" style="gap:2px">
          ${iconAction('edit', 'habit-edit', h.id, 'تعديل')}
          ${iconAction(h.isActive ? 'archive' : 'restore', 'habit-active', h.id, h.isActive ? 'إيقاف مؤقت' : 'إعادة تفعيل')}
        </div>
      </div>
      ${h.description ? `<div class="tiny muted">${esc(h.description)}</div>` : ''}
      <div class="row between" style="margin-top:8px">
        <span class="badge orange" style="gap:5px">${icon('flame')} ${streak} يوم متتالي</span>
        <span class="small muted">${last7} من 7 أيام</span>
      </div>
      <div class="habit-days" aria-label="آخر 7 أيام">
        ${days.map(day => `<button type="button" class="hd ${done.has(day) ? 'on' : ''} ${day === TODAY ? 'today' : ''}" data-action="habit-toggle-day" data-id="${h.id}" data-value="${day}" title="${attr(Dates.formatFull(day))}">${esc(DAYS_SHORT[Dates.dayIndex(day)])}</button>`).join('')}
      </div>
      <div class="inline-actions">
        <button type="button" class="btn small ${todayDone ? 'ghost' : ''}" data-action="habit-toggle" data-id="${h.id}">${todayDone ? 'إلغاء تسجيل اليوم' : 'تسجيل اليوم'}</button>
      </div>
    </article>`;
  };

  return pageHead('العادات', 'الثبات أهم من الكمال')
    + card(`
      <div class="row between">
        <div>
          <div class="small bold">إنجاز هذا الشهر</div>
          <div class="tiny muted">${mStats.done} من ${mStats.possible} فرصة</div>
        </div>
        <div style="font-size:1.3rem;font-weight:700;color:var(--primary)">${pct}%</div>
      </div>
      <div style="margin-top:8px">${progressBar(pct)}</div>
    `)
    + sectionTitle('عاداتك النشطة')
    + (active.length ? active.map(habitCard).join('') : emptyCard({ iconName: 'heart', text: 'لا عادات نشطة', action: `<button type="button" class="btn small" data-action="habit-new">${icon('plus')} عادة جديدة</button>` }))
    + (inactive.length ? `<details style="margin-top:12px">
        <summary class="small muted" style="cursor:pointer;padding:6px 2px">عادات موقوفة (${inactive.length})</summary>
        ${inactive.map(habitCard).join('')}
      </details>` : '');
}

// =====================================================================
// الطوارئ
// =====================================================================
function viewEmergency() {
  const ov = C.emergencyOverview(state.emergencies, TODAY);
  const list = [...state.emergencies].sort((a, b) =>
    (C.isEmergencyActive(b) ? 1 : 0) - (C.isEmergencyActive(a) ? 1 : 0)
    || a.dueDate - b.dueDate || a.id - b.id);

  return pageHead('الطوارئ', 'امتصاص المستجدات دون فقدان المسار')
    + `<div class="grid-4" style="margin-bottom:10px">
        ${statBox('نشطة', String(ov.active), ov.active ? 'orange' : '')}
        ${statBox('تحتاج جدولة', String(ov.needs), ov.needs ? 'red' : '')}
        ${statBox('متأخرة', String(ov.overdue), ov.overdue ? 'red' : '')}
        ${statBox('منجزة', String(ov.done), 'green')}
      </div>`
    + `<div class="tiny muted" style="margin-bottom:12px">الوقت المتوقع لكل الأعمال غير الملغاة: ${fmtMinutes(ov.minutes)} • صمام الأمان: ${esc(state.settings.safetyValve)}</div>`
    + (list.length ? list.map(e => {
      const active = C.isEmergencyActive(e);
      const overdue = C.isEmergencyOverdue(e, TODAY);
      return `<article class="card">
        <div class="row between" style="align-items:flex-start">
          <b>${esc(e.title)}</b>
          ${badge(e.status, statusTone(e.status))}
        </div>
        <div class="li-sub" style="margin-top:4px">
          ${badge(e.type, 'blue')}
          ${badge(e.urgency, e.urgency === 'فوري' || e.urgency === 'عاجل' ? 'red' : 'gray')}
          <span>${icon('calendar')} ${esc(Dates.formatShort(e.dueDate))}${e.dueTime != null ? ' ' + esc(Dates.formatTime(e.dueTime)) : ''}</span>
          <span>${icon('clock')} ${fmtMinutes(e.expectedDurationMin)}</span>
          ${overdue ? badge('متأخر', 'red') : ''}
        </div>
        ${e.description ? `<p class="small muted" style="margin-top:6px">${esc(e.description)}</p>` : ''}
        ${e.outcome ? `<div class="form-note" style="margin-top:8px;margin-bottom:0">النتيجة: ${esc(e.outcome)}${e.actualDurationMin != null ? ` • الوقت الفعلي ${fmtMinutes(e.actualDurationMin)}` : ''}</div>` : ''}
        <div class="inline-actions">
          ${active ? `<button type="button" class="btn small" data-action="emergency-complete" data-id="${e.id}">${icon('check')} إنجاز</button>
            <button type="button" class="btn small orange" data-action="emergency-reschedule" data-id="${e.id}">${icon('clock')} إعادة جدولة</button>` : ''}
          ${e.status === 'منجز' ? `<button type="button" class="btn small ghost" data-action="emergency-reopen" data-id="${e.id}">إعادة فتح</button>` : ''}
          <button type="button" class="btn small ghost" data-action="emergency-edit" data-id="${e.id}">تعديل</button>
          <button type="button" class="btn small ghost" data-action="emergency-delete" data-id="${e.id}">حذف</button>
        </div>
      </article>`;
    }).join('') : emptyCard({
      iconName: 'alarm',
      text: 'لا أعمال طارئة مسجلة',
      action: `<button type="button" class="btn small" data-action="emergency-new">${icon('plus')} تسجيل طارئ</button>`
    }));
}

// =====================================================================
// الملاحظات
// =====================================================================
function viewNotes() {
  const cats = ['الكل', ...NOTE_CATEGORIES];
  let list = [...state.notes];
  if (view.noteFilter !== 'الكل') list = list.filter(n => n.category === view.noteFilter);
  list.sort((a, b) => b.date - a.date || b.id - a.id);

  return pageHead('الملاحظات', `${state.notes.length} ملاحظة محفوظة`)
    + `<div class="chips">${cats.map(c => chipBtn(c, view.noteFilter === c, 'note-filter', c)).join('')}</div>`
    + (list.length ? list.map(n => `
      <article class="card">
        <div class="row between" style="align-items:flex-start">
          <b>${esc(n.title || 'بدون عنوان')}</b>
          ${badge(n.category, 'gray')}
        </div>
        <p class="small" style="white-space:pre-wrap;margin-top:6px;line-height:1.75">${esc(n.content)}</p>
        ${n.linkedType && n.linkedType !== 'لا شيء' ? `<div class="tiny muted" style="margin-top:6px">${icon('lock')} مرتبطة بـ ${esc(n.linkedType)}: ${esc(n.linkedLabel || '')}</div>` : ''}
        <div class="row between" style="margin-top:8px">
          <span class="tiny muted">${esc(Dates.formatShort(n.date))}</span>
          <div class="row" style="gap:2px">
            ${iconAction('edit', 'note-edit', n.id, 'تعديل')}
            ${iconAction('trash', 'note-delete', n.id, 'حذف', 'danger')}
          </div>
        </div>
      </article>`).join('')
      : emptyCard({
        iconName: 'notes',
        text: 'لا ملاحظات في هذا التصنيف',
        action: `<button type="button" class="btn small" data-action="note-new">${icon('plus')} ملاحظة جديدة</button>`
      }));
}

// =====================================================================
// التقارير
// =====================================================================
function reportRange() {
  const anchor = view.reportAnchor ?? TODAY;
  switch (view.reportTab) {
    case 'week': {
      const s = C.weekStartOf(anchor);
      return { from: s, to: s + 6, label: `${Dates.formatShort(s)} – ${Dates.formatShort(s + 6)}` };
    }
    case 'month': {
      const p = fromEpochDay(anchor);
      const [a, b] = C.monthRange(p.y, p.m);
      return { from: a, to: b, label: Dates.formatMonthYear(p.y, p.m) };
    }
    case 'year': {
      const p = fromEpochDay(anchor);
      const [a, b] = C.yearRange(p.y);
      return { from: a, to: b, label: `سنة ${p.y}` };
    }
    default:
      return { from: anchor, to: anchor, label: Dates.formatFull(anchor) };
  }
}

function viewReports() {
  const { from, to, label } = reportRange();
  const sums = C.rangeSums(state.transactions, from, to);
  const tStats = C.taskStats(state.tasks, from, to);
  const hStats = C.habitStats(state.habits, state.habitLogs, from, to);
  const cats = C.expensesByCategory(state.transactions, from, to);
  const shop = C.shopPeriodTotals(state.shopOperations, from, to);
  const em = C.emergencyPeriodStats(state.emergencies, from, to);
  const dSum = C.debtSummary(C.debtStatsAll(state.debts, state.debtPayments, TODAY, state.settings.debtAlertDays));
  const goals = state.goals.filter(g => g.startDate <= to && g.endDate >= from);
  const avg = C.averageProgress(goals);
  const anchor = view.reportAnchor ?? TODAY;
  const anchorP = fromEpochDay(anchor);
  const monthNote = state.monthNotes.find(n => n.year === anchorP.y && n.month === anchorP.m);
  const review = view.reportTab === 'day' ? state.reviews.find(r => r.date === anchor) : null;
  const dayTasks = view.reportTab === 'day' ? C.tasksDue(state.tasks, anchor) : [];
  const tabs = [['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري'], ['year', 'سنوي']];
  const hijriSub = state.settings.hijriEnabled && view.reportTab === 'day' ? ` • ${Hijri.format(anchor)}` : '';

  return pageHead('التقارير', esc(label + hijriSub),
    `<button type="button" class="btn small ghost" data-action="report-print">${icon('print')} طباعة</button>`)
    + `<div class="chips">${tabs.map(([v, l]) => chipBtn(l, view.reportTab === v, 'report-tab', v)).join('')}</div>`
    + card(`
      <div class="month-nav">
        <button type="button" class="icon-btn" data-action="report-nav" data-value="-1" aria-label="السابق"><span style="display:inline-block;transform:rotate(180deg)">${icon('chevron')}</span></button>
        <div class="mn-title">${esc(label)}</div>
        <button type="button" class="icon-btn" data-action="report-nav" data-value="1" aria-label="التالي">${icon('chevron')}</button>
        <button type="button" class="btn small ghost" data-action="report-today">اليوم</button>
      </div>
    `)
    + card(`
      <div class="card-title">${icon('money')}<span>المال</span></div>
      <div class="grid-3">
        ${statBox('الدخل', Money.format(sums.incTotal), 'green')}
        ${statBox('المصروف', Money.format(sums.expTotal), 'orange')}
        ${statBox('الصافي', Money.format(sums.netTotal), sums.netTotal >= 0 ? 'green' : 'red')}
      </div>
      <div class="kpi-line" style="margin-top:8px"><span class="k">شخصي (دخل − مصروف)</span><span class="v ${sums.netP >= 0 ? 'pos' : 'neg'}">${Money.format(sums.netP)}</span></div>
      <div class="kpi-line"><span class="k">المحل (دخل − مصروف)</span><span class="v ${sums.netS >= 0 ? 'pos' : 'neg'}">${Money.format(sums.netS)}</span></div>
    `)
    + card(`
      <div class="card-title">${icon('tasks')}<span>المهام والعادات</span></div>
      <div class="kpi-line"><span class="k">مهام الفترة</span><span class="v">${tStats.done} منجز من ${tStats.total}</span></div>
      ${progressBar(tStats.total ? (tStats.done * 100) / tStats.total : 0)}
      <div class="kpi-line" style="margin-top:8px"><span class="k">عادات مسجلة</span><span class="v">${hStats.done} من ${hStats.possible} فرصة</span></div>
      ${progressBar(hStats.possible ? (hStats.done * 100) / hStats.possible : 0, 'orange')}
    `)
    + card(`
      <div class="card-title">${icon('shop')}<span>المحل والطوارئ</span></div>
      <div class="kpi-line"><span class="k">مبيعات/خدمات مسجلة</span><span class="v">${Money.format(shop.revenue)}</span></div>
      <div class="kpi-line"><span class="k">الربح</span><span class="v ${shop.profit >= 0 ? 'pos' : 'neg'}">${Money.format(shop.profit)}</span></div>
      <div class="kpi-line"><span class="k">عدد العمليات</span><span class="v">${shop.count}</span></div>
      <div class="kpi-line"><span class="k">أعمال طارئة</span><span class="v">${em.count} • ${fmtMinutes(em.minutes)}</span></div>
    `)
    + card(`
      <div class="card-title">${icon('debt')}<span>الديون (الوضع الحالي)</span></div>
      <div class="kpi-line"><span class="k">عليّ</span><span class="v neg">${Money.format(dSum.onMe)}</span></div>
      <div class="kpi-line"><span class="k">لي</span><span class="v pos">${Money.format(dSum.forMe)}</span></div>
      <div class="kpi-line"><span class="k">متأخرة / قريبة</span><span class="v">${dSum.overdueCount} / ${dSum.dueSoonCount}</span></div>
    `)
    + (goals.length ? card(`
        <div class="card-title">${icon('target')}<span>الأهداف المتقاطعة مع الفترة</span></div>
        <div class="kpi-line"><span class="k">عدد الأهداف</span><span class="v">${goals.length}</span></div>
        <div class="kpi-line"><span class="k">متوسط التقدم</span><span class="v">${avg}%</span></div>
        ${progressBar(avg)}
      `) : '')
    + (cats.length ? card(`
        <div class="card-title">${icon('chart')}<span>أعلى تصنيفات المصروف</span></div>
        ${barsList(cats.slice(0, 6), cats.reduce((s, x) => s + x.amount, 0))}
      `) : '')
    + (view.reportTab === 'day' ? card(`
        <div class="card-title">${icon('tasks')}<span>مهام ${esc(Dates.formatFull(anchor))}</span></div>
        ${dayTasks.length ? dayTasks.map(todayTaskRow).join('') : '<p class="muted small">لا مهام في هذا اليوم.</p>'}
      `) : '')
    + (review ? card(`
        <div class="card-title">${icon('check')}<span>مراجعة اليوم</span><span class="spacer"></span><button type="button" class="btn small ghost" data-action="review-edit" data-id="${anchor}">تعديل</button></div>
        <div class="small" style="line-height:1.9">
          <div><b>أعمال مستجدة:</b> ${review.hadEmergencies ? esc(review.impactNote || 'نعم') : 'لا'}</div>
          ${review.win ? `<div><b>أفضل إنجاز:</b> ${esc(review.win)}</div>` : ''}
          ${review.lesson ? `<div><b>الدرس:</b> ${esc(review.lesson)}</div>` : ''}
          ${review.tomorrowFocus ? `<div><b>تركيز الغد:</b> ${esc(review.tomorrowFocus)}</div>` : ''}
        </div>
      `) : (view.reportTab === 'day' ? card(`
        <div class="row between"><div class="card-title" style="margin:0">${icon('check')}<span>مراجعة اليوم</span></div>
          <button type="button" class="btn small ghost" data-action="review-edit" data-id="${anchor}">كتابة</button></div>
      `) : ''))
    + (view.reportTab === 'month' ? card(`
        <div class="card-title">${icon('notes')}<span>ملاحظات الشهر</span><span class="spacer"></span>
          <button type="button" class="btn small ghost" data-action="month-note-edit" data-value="${anchorP.y}-${anchorP.m}">تعديل</button>
        </div>
        ${monthNote && (monthNote.notes || monthNote.challenges) ? `
          ${monthNote.notes ? `<p class="small" style="white-space:pre-wrap">${esc(monthNote.notes)}</p>` : ''}
          ${monthNote.challenges ? `<p class="small muted" style="white-space:pre-wrap;margin-top:6px"><b>التحديات:</b> ${esc(monthNote.challenges)}</p>` : ''}
        ` : '<p class="muted small">لم تُكتب ملاحظات لهذا الشهر بعد.</p>'}
      `) : '');
}

// =====================================================================
// الخطة السنوية
// =====================================================================
function goalItem(g) {
  return `<div class="goal-item">
    <div class="g-title">${esc(g.title)}</div>
    <div class="g-meta">
      ${badge(g.field, 'gray')}
      ${badge(g.status, statusTone(g.status))}
      ${g.priority ? badge(`أولوية ${g.priority}`, g.priority === 1 ? 'red' : g.priority === 2 ? 'orange' : 'green') : ''}
      ${g.isOriginal ? badge('من الخطة الأصلية', 'blue') : ''}
    </div>
    <div class="row" style="gap:6px">
      <div class="grow">${progressBar(g.progress, g.progress >= 100 ? '' : 'orange')}</div>
      <span class="small bold" style="min-width:36px;text-align:left">${g.progress}%</span>
      ${iconAction('chart', 'goal-progress', g.id, 'تحديث التقدم')}
      ${iconAction('edit', 'goal-edit', g.id, 'تعديل')}
      ${iconAction('trash', 'goal-delete', g.id, 'حذف', 'danger')}
    </div>
    ${g.notes ? `<div class="tiny muted" style="margin-top:2px">${esc(g.notes)}</div>` : ''}
  </div>`;
}

function viewPlan() {
  const tabs = [['goals', 'أهدافي'], ['doc', 'وثيقة الخطة']];
  let body = '';

  if (view.planTab === 'goals') {
    const qFilter = view.planQuarter;
    const filtered = state.goals.filter(g => qFilter === 'all' || g.quarter === Number(qFilter));
    const avg = C.averageProgress(state.goals);
    const completed = state.goals.filter(g => g.status === 'مكتمل').length;

    body = card(`
      <div class="row between">
        <div><div class="small bold">متوسط التقدم العام</div><div class="tiny muted">${completed} هدف مكتمل من ${state.goals.length}</div></div>
        <div style="font-size:1.3rem;font-weight:700;color:var(--primary)">${avg}%</div>
      </div>
      <div style="margin-top:8px">${progressBar(avg)}</div>
    `)
    + `<div class="chips" style="margin-top:12px">
        ${[['all', 'الكل'], ['0', 'سنوي'], ['1', 'Q1 التخلية'], ['2', 'Q2 التأسيس'], ['3', 'Q3 التحلية'], ['4', 'Q4 الحصاد']]
          .map(([v, l]) => chipBtn(l, String(qFilter) === v, 'plan-quarter', v)).join('')}
      </div>`;

    const quarters = qFilter === 'all' ? [0, 1, 2, 3, 4] : [Number(qFilter)];
    for (const q of quarters) {
      const list = filtered.filter(g => g.quarter === q);
      if (!list.length) continue;
      let inner;
      if (q === 0) {
        inner = list.map(goalItem).join('');
      } else {
        const months = [...new Set(list.map(g => g.month))].sort((a, b) => a - b);
        inner = months.map(m => `
          <div class="small bold" style="margin:10px 0 2px;color:var(--secondary)">${esc(MONTHS[m - 1])} ${list[0].year}</div>
          ${list.filter(g => g.month === m).map(goalItem).join('')}`).join('');
      }
      const ref = q > 0 ? PlanReference.QUARTERS[q - 1] : null;
      body += `<section class="card" style="margin-top:12px">
        <div class="row between">
          <div class="card-title" style="margin:0">${icon('target')}<span>${q === 0 ? 'أهداف السنة' : esc(ref.title)}</span></div>
          ${badge(`${list.length} هدف`, 'gray')}
        </div>
        ${ref ? `<div class="tiny muted">${esc(ref.period)} • ${esc(ref.focus)}</div>` : ''}
        <div style="margin:8px 0 4px">${progressBar(C.averageProgress(list), 'orange')}</div>
        ${inner}
      </section>`;
    }
    if (!filtered.length) body += emptyCard({ iconName: 'target', text: 'لا أهداف في هذا التصنيف', action: `<button type="button" class="btn small" data-action="goal-new">${icon('plus')} هدف جديد</button>` });
  } else {
    const fieldProgress = {};
    for (const f of GOAL_FIELDS) {
      const list = state.goals.filter(g => g.field === f);
      fieldProgress[f] = C.averageProgress(list);
    }
    body = card(`
      <div class="row" style="gap:12px;align-items:flex-start">
        <div style="flex:1">
          <h2 style="font-size:1.15rem">${esc(PlanReference.PLAN_TITLE)}</h2>
          <p class="small muted" style="margin-top:2px">${esc(PlanReference.PLAN_SUBTITLE)}</p>
          <p class="small" style="margin-top:8px;color:var(--secondary);font-weight:700">${esc(PlanReference.SLOGAN)}</p>
        </div>
        <img src="./icons/icon-192.png" width="56" height="56" alt="" style="border-radius:14px;flex:none">
      </div>
    `)
    + `<section class="card doc" style="margin-top:12px">
        <div class="row between"><h2 style="font-size:1.05rem">${icon('book')} ${esc(PlanReference.WEEKLY_TITLE)}</h2></div>
        <p class="small muted">${esc(PlanReference.WEEKLY_SUBTITLE)}</p>

        <h3>خطة الأرباع</h3>
        ${PlanReference.QUARTERS.map(q => `<div class="q-card"><b>${esc(q.title)} <span class="badge orange">${esc(q.period)}</span></b><span>${esc(q.focus)}</span></div>`).join('')}

        <h3>قواعد التشغيل</h3>
        ${PlanReference.OPERATING_RULES.map(r => `<p style="margin-bottom:6px"><b class="badge ${r.label === 'ثابت' ? 'green' : 'orange'}">${esc(r.label)}</b> ${esc(r.text)}</p>`).join('')}

        <h3>القالب اليومي</h3>
        ${PlanReference.DAILY_TEMPLATE.map(d => `<div class="q-card" style="border-color:var(--primary)"><b>${esc(d.title)} <span class="badge ${d.flexibility === 'ثابت' ? 'green' : d.flexibility === 'مرن' ? 'orange' : 'blue'}">${esc(d.flexibility)}</span></b><span>${esc(d.text)}</span></div>`).join('')}

        <h3>تدرّج برنامج المساء</h3>
        ${PlanReference.EVENING_PROGRESSION.map(e => `<p style="margin-bottom:4px"><b class="badge blue">${esc(e.tag)}</b> ${esc(e.text)}</p>`).join('')}

        <h3>قواعد التنفيذ</h3>
        <ul>${PlanReference.EXECUTION_RULES.map(r => `<li>${esc(r)}</li>`).join('')}</ul>

        <h3>لوحة الحصاد السنوي 2027</h3>
        ${PlanReference.HARVEST_AXES.map(axis => `
          <div class="harvest-axis" style="margin-bottom:8px">
            <div class="ha-head">${icon(axis === 'إيماني' ? 'mosque' : axis === 'مهني' ? 'briefcase' : axis === 'علمي' ? 'graduation' : 'user')} ${esc(axis)}</div>
            <p class="small muted">${esc(PlanReference.HARVEST_GOALS_2027[axis] || '')}</p>
            <div style="margin-top:6px">${progressBar(fieldProgress[axis] || 0, 'orange')}</div>
            <div class="tiny muted" style="margin-top:3px">تقدم أهدافك في هذا المحور: ${fieldProgress[axis] || 0}%</div>
          </div>`).join('')}

        <h3>المصدر</h3>
        <p class="tiny muted">${esc(PlanReference.SEED_SOURCE)}</p>
      </section>`;
  }

  return pageHead('الخطة السنوية', '2027 — التخلية قبل التحلية')
    + `<div class="chips">${tabs.map(([v, l]) => chipBtn(l, view.planTab === v, 'plan-tab', v)).join('')}</div>`
    + body;
}

// =====================================================================
// المزيد
// =====================================================================
function viewMore() {
  const items = [
    ['الديون', 'debt', 'debts'],
    ['المحل والمخزون', 'shop', 'shop'],
    ['العادات', 'heart', 'habits'],
    ['الطوارئ', 'alarm', 'emergency'],
    ['الملاحظات', 'notes', 'notes'],
    ['التقارير', 'chart', 'reports'],
    ['الخطة السنوية', 'target', 'plan'],
    ['الإعدادات', 'settings', 'settings']
  ];
  return pageHead('المزيد', 'كل الأدوات في مكان واحد')
    + (isStandalone() ? '' : `<div class="install-banner">
        <div class="ib-icon">${icon('install')}</div>
        <div class="ib-main"><b>ثبّت التطبيق على جهازك</b>يعمل دون اتصال ويظهر كأيقونة مستقلة.</div>
        <button type="button" class="btn small" data-action="install">تثبيت</button>
      </div>`)
    + `<div class="grid-2" style="gap:10px">
        ${items.map(([label, ic, route]) => `
          <button type="button" class="tile" style="flex-direction:row;justify-content:flex-start;min-height:64px;text-align:start;padding:12px 14px;gap:12px" data-action="go" data-value="${route}">
            ${icon(ic)}<span style="font-size:.9rem;font-weight:700">${esc(label)}</span>
          </button>`).join('')}
      </div>`
    + sectionTitle('عن التطبيق')
    + card(`
        <p class="small">«${esc(APP_NAME)}» — نسخة الويب القابلة للتثبيت (PWA) من تطبيق أندرويد «${esc(APP_NAME)}: التخلية قبل التحلية». كل البيانات محفوظة في هذا المتصفح فقط، دون خادم ودون حساب.</p>
        <p class="tiny muted" style="margin-top:8px">الإصدار ${esc(APP_VERSION)} • تعمل دون اتصال بعد أول فتح • يمكن تصدير نسخة احتياطية من الإعدادات.</p>
        <div class="inline-actions" style="margin-top:10px">
          <a class="btn small ghost" href="./download/Mazkirati2027-v1.1.0-debug.apk" download>${icon('download')} تطبيق أندرويد (APK)</a>
          <button type="button" class="btn small ghost" data-action="go" data-value="settings">${icon('settings')} الإعدادات</button>
        </div>
      `);
}

// =====================================================================
// الإعدادات
// =====================================================================
function settingRow({ ic, title, sub = '', action = '', value = '', chevron = true, right = '', href = '' }) {
  const inner = `
    <span class="sr-icon">${icon(ic)}</span>
    <span class="sr-main"><span class="sr-title">${esc(title)}</span>${sub ? `<span class="sr-sub">${esc(sub)}</span>` : ''}</span>
    ${right}
    ${chevron ? `<span class="chev">${icon('chevron')}</span>` : ''}`;
  if (href) return `<a class="setting-row" href="${attr(href)}" ${href.endsWith('.apk') ? 'download' : ''}>${inner}</a>`;
  return `<button type="button" class="setting-row" data-action="${action}" data-value="${attr(value)}">${inner}</button>`;
}

function notificationsCard() {
  const perm = notificationPermission();
  const enabled = state.settings.notificationsEnabled;
  const statusText = !notificationsSupported()
    ? 'غير مدعوم في هذا المتصفح'
    : perm === 'granted'
      ? (enabled ? 'التذكير اليومي مفعّل' : 'الإذن ممنوح، والتذكير متوقف')
      : perm === 'denied'
        ? 'الإذن مرفوض من إعدادات المتصفح'
        : 'لم يُطلب الإذن بعد';
  let controls = '';
  if (notificationsSupported() && perm === 'default') {
    controls = `<button type="button" class="btn small block" data-action="notifications-enable">${icon('bell')} تفعيل الإشعارات</button>`;
  } else if (perm === 'granted') {
    controls = enabled
      ? `<div class="row wrap" style="gap:8px;margin-top:4px">
          <button type="button" class="btn small ghost" data-action="notifications-test">إشعار تجريبي</button>
          <button type="button" class="btn small ghost" data-action="notifications-disable">إيقاف التذكير</button>
        </div>`
      : `<button type="button" class="btn small block" data-action="notifications-enable">تفعيل التذكير اليومي</button>`;
  } else if (perm === 'denied') {
    controls = '<div class="form-note warn" style="margin:8px 0 0">افتح إعدادات الموقع في المتصفح واسمح بالإشعارات، ثم أعد تحميل التطبيق.</div>';
  }
  const optRow = (key, ic, title, sub) => settingRow({
    ic, title, sub, action: 'settings-notify-opt', value: key,
    right: badge(state.settings[key] !== false ? 'مفعّل' : 'متوقف', state.settings[key] !== false ? 'green' : 'gray')
  });
  return card(`
    <div class="card-title" style="margin-bottom:4px">${icon('bell')}<span>الإشعارات والتذكيرات</span><span class="spacer"></span>${badge(enabled ? 'مفعّلة' : 'متوقفة', enabled ? 'green' : 'gray')}</div>
    <p class="small muted" style="margin-bottom:6px">${esc(statusText)}</p>
    ${perm === 'granted' ? settingRow({ ic: 'clock', title: 'وقت التذكير اليومي المجمّع', sub: Dates.formatTime(state.settings.notifyTimeMin), action: 'settings-notify-time' }) : ''}
    ${optRow('notifyTaskItems', 'tasks', 'تذكير المهام في وقتها', 'قبل وقت التنفيذ بالمهلة المحددة لكل مهمة')}
    ${optRow('notifyScheduleItems', 'calendar', 'تذكير بنود الجدول', 'قبل بداية البند في يومه')}
    ${optRow('notifyLowStock', 'warning', 'تنبيه المخزون المنخفض', 'سلع عند حد التنبيه أو أقل')}
    ${controls}
    <p class="tiny muted" style="margin-top:8px">تعمل الإشعارات والمتصفح مفتوح، أو في الخلفية إذا دعم المتصفح «المزامنة الدورية» بعد تثبيت التطبيق. لا يوجد خادم دفع مدفوع/مُدار: لا تصل إشعارات فورية والتطبيق مغلق تمامًا خارج دعم المتصفح.</p>
  `);
}

// ------------------------------ قفل PIN ------------------------------
function pinCard() {
  const enabled = pinEnabled();
  return card(`
    <div class="card-title" style="margin-bottom:4px">${icon('lock')}<span>قفل التطبيق (PIN)</span><span class="spacer"></span>${badge(enabled ? 'مفعّل' : 'غير مفعّل', enabled ? 'green' : 'gray')}</div>
    <p class="small muted" style="margin-bottom:6px">${enabled
      ? 'يُطلب الرمز عند كل فتح جديد للتطبيق في هذا المتصفح. القفل يحمي الشاشة فقط ولا يشفّر البيانات المحفوظة محليًا.'
      : 'احمِ شاشة التطبيق برمز من 4 إلى 8 أرقام عند فتحه على هذا الجهاز.'}</p>
    ${enabled
      ? settingRow({ ic: 'edit', title: 'تغيير رمز PIN', action: 'pin-change' })
        + settingRow({ ic: 'close', title: 'إلغاء قفل PIN', sub: 'يتطلب إدخال الرمز الحالي', action: 'pin-disable' })
        + settingRow({ ic: 'lock', title: 'قفل التطبيق الآن', action: 'lock-now' })
      : settingRow({ ic: 'lock', title: 'تعيين رمز PIN', action: 'pin-set' })}
    <p class="tiny muted" style="margin-top:8px">عند نسيان الرمز لا يمكن استعادته؛ يمكن مسح بيانات الموقع (ستفقد البيانات غير المصدَّرة). احفظ نسخة احتياطية دائمًا.</p>
  `);
}

// ------------------------------ النسخ الاحتياطي ------------------------------
function backupCard() {
  const autos = listAutoBackups(localStorage);
  const on = state.settings.autoBackupEnabled !== false;
  return card(`
    ${settingRow({ ic: 'backup', title: 'تصدير نسخة احتياطية (JSON)', sub: 'كل البيانات: مهام، مال، ديون، محل، ملاحظات...', action: 'backup-export' })}
    ${settingRow({ ic: 'lock', title: 'تصدير نسخة مشفّرة (.mzk.json)', sub: 'AES-GCM 256 بعبارة مرور — مناسبة للنقل أو الرفع للسحابة', action: 'backup-enc-export' })}
    ${settingRow({ ic: 'restore', title: 'استيراد نسخة احتياطية', sub: 'يقبل JSON العادية والمشفّرة .mzk.json', action: 'backup-import' })}
    ${settingRow({ ic: 'download', title: 'تصدير المعاملات (CSV)', sub: 'لفتحها في إكسل أو Google Sheets', action: 'backup-csv' })}
    ${settingRow({ ic: 'refresh', title: 'النسخ التلقائي داخل المتصفح', sub: on ? `مفعّل • لقطات محلية لآخر ${AUTO_MAX_DAYS} أيام (${autos.length} متاحة) — غير مشفّرة` : 'متوقف', action: 'settings-auto-backup', right: badge(on ? 'مفعّل' : 'متوقف', on ? 'green' : 'gray') })}
    ${autos.length ? `<div class="auto-backup-list">${autos.map(a => `<div class="row between" style="gap:8px;padding:7px 0;border-top:1px solid var(--outline-variant)">
        <span class="small">${esc(a.day)} <span class="tiny muted">• ${Math.max(1, Math.round(a.bytes / 1024))} ك.ب</span></span>
        <button type="button" class="btn small ghost" data-action="auto-backup-restore" data-value="${attr(a.day)}">استعادة</button>
      </div>`).join('')}</div>` : ''}
    ${settingRow({ ic: 'refresh', title: 'إعادة تعيين إلى الخطة الأصلية', sub: 'يمسح كل تعديلاتك وبياناتك المحلية', action: 'backup-reset' })}
    <input type="file" id="import-file" accept="application/json,.json" hidden data-change="import-file">
  `);
}

// ------------------------------ المزامنة السحابية ------------------------------
function syncCard() {
  const cfg = readSyncCfg();
  const configured = !!(cfg.url && cfg.id && cfg.pass);
  return card(`
    <div class="card-title" style="margin-bottom:4px">${icon('refresh')}<span>المزامنة السحابية (اختيارية)</span><span class="spacer"></span>${badge(configured ? 'مهيّأة' : 'غير مهيّأة', configured ? 'green' : 'gray')}</div>
    <p class="small muted" style="margin-bottom:6px">${configured
      ? `الخادم: ${esc(cfg.url)}<br>رمز المزامنة: ${esc(cfg.id)} • آخر رفع: ${esc(lastSyncLabel())}`
      : 'لمزامنة نسخة مشفّرة بين الهاتف والويب عبر خادمك الخاص (sync-server/server.mjs). الخادم يخزّن بيانات مشفّرة فقط ولا يعرف عبارة المرور.'}</p>
    ${settingRow({ ic: 'settings', title: configured ? 'تعديل إعدادات المزامنة' : 'إعداد المزامنة', action: 'sync-config' })}
    ${configured ? `
      <div class="inline-actions" style="margin-top:8px">
        <button type="button" class="btn small" data-action="sync-push">رفع الآن</button>
        <button type="button" class="btn small ghost" data-action="sync-pull">جلب واستبدال</button>
      </div>
      <p class="tiny muted" style="margin-top:6px">${cfg.autoPush ? 'الرفع التلقائي مفعّل بعد كل تعديل (خلال ثوانٍ).' : 'الرفع يدوي — يمكنك تفعيل الرفع التلقائي من الإعداد.'} عبارة المرور محفوظة في هذا المتصفح فقط ولا تُصدَّر مع النسخ الاحتياطية.</p>` : ''}
  `);
}

function sheetPinForm(mode) {
  const changing = mode === 'change' || mode === 'disable';
  const title = mode === 'disable' ? 'إلغاء قفل PIN' : mode === 'change' ? 'تغيير رمز PIN' : 'تعيين رمز PIN';
  const newFields = mode === 'disable' ? '' : `
      <div class="field"><label>رمز PIN الجديد (4–8 أرقام)</label><input class="input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="newPin" autocomplete="new-password" required></div>
      <div class="field"><label>تأكيد رمز PIN الجديد</label><input class="input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="confirmPin" autocomplete="new-password" required></div>`;
  openSheet({
    title,
    body: `<form data-form="${mode === 'disable' ? 'pin-disable' : 'pin-set'}">
      ${changing ? `<div class="field"><label>رمز PIN الحالي</label><input class="input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" name="currentPin" autocomplete="current-password" required></div>` : ''}
      ${newFields}
      <div class="form-note">${mode === 'disable'
        ? 'أدخل الرمز الحالي للتأكيد. يمكنك إعادة تعيين الرمز بإلغاء القفل ثم تعيين رمز جديد.'
        : 'أرقام فقط من 4 إلى 8 خانات. لا تُحفظ العبارة نفسها بل بصمة SHA-256 مع ملح عشوائي. القفل يحمي شاشة التطبيق على هذا الجهاز فقط.'}</div>
      ${formButtons(mode === 'disable' ? 'إلغاء القفل' : 'حفظ الرمز')}
    </form>`
  });
}

function sheetExportEncrypted() {
  openSheet({
    title: 'تصدير نسخة مشفّرة',
    body: `<form data-form="backup-enc">
      <div class="field"><label>عبارة المرور (6 أحرف على الأقل)</label><input class="input" type="password" name="pass" autocomplete="new-password" minlength="6" required></div>
      <div class="field"><label>تأكيد عبارة المرور</label><input class="input" type="password" name="pass2" autocomplete="new-password" minlength="6" required></div>
      <div class="form-note">تُشفَّر النسخة في متصفحك بـ AES-GCM 256 ومفتاح مشتق بـ PBKDF2-SHA256. احفظ عبارة المرور في مكان آمن؛ لا يمكن استعادة الملف بدونها.</div>
      ${formButtons('تشفير وتنزيل')}
    </form>`
  });
}

let pendingEncryptedBackup = null;

function sheetDecryptBackup() {
  openSheet({
    title: 'استيراد نسخة مشفّرة',
    body: `<form data-form="backup-dec">
      <div class="field"><label>عبارة مرور النسخة</label><input class="input" type="password" name="pass" autocomplete="current-password" required></div>
      <div class="form-note">بعد فك التشفير سيتم استبدال البيانات المحلية الحالية بمحتوى النسخة.</div>
      ${formButtons('فك التشفير واستيراد')}
    </form>`
  });
}

function sheetSyncConfig() {
  const cfg = readSyncCfg();
  openSheet({
    title: 'إعدادات المزامنة السحابية',
    body: `<form data-form="sync-config">
      ${textField('url', cfg.url, 'رابط الخادم', { required: true, placeholder: 'http://localhost:8787 أو https://...' })}
      ${textField('id', cfg.id, 'رمز المزامنة (6–64 حرفًا لاتينيًا/رقمًا)', { required: true, placeholder: 'مثال: bayt-2027' })}
      <div class="field"><label>عبارة مرور المزامنة (8 أحرف على الأقل)</label><input class="input" type="password" name="pass" autocomplete="off" minlength="8" required value="${attr(cfg.pass)}"></div>
      <label class="check"><input type="checkbox" name="autoPush" ${cfg.autoPush ? 'checked' : ''}> رفع تلقائي بعد كل تعديل</label>
      <div class="form-note">استخدم نفس الرابط والرمز وعبارة المرور على الهاتف والويب. البيانات تُشفَّر في المتصفح قبل الرفع (AES-GCM + PBKDF2). شغّل الخادم محليًا: <code dir="ltr">node sync-server/server.mjs</code> ثم استخدم رابطه. لا يوجد خادم سحابي مجاني مضمّن داخل التطبيق.</div>
      ${formButtons('حفظ الإعدادات')}
    </form>`
  });
}

function viewSettings() {
  const theme = state.settings.themeMode;
  const counts = store.counts();
  const audit = state.audit.slice(0, 40);
  return pageHead('الإعدادات', 'المظهر، البيانات، والنسخ الاحتياطي')
    + `<div class="settings-group">
      ${card(`
        <div class="field" style="margin:10px 0 12px">
          <label>المظهر</label>
          <div class="segmented">
            ${[['system', 'النظام'], ['light', 'فاتح'], ['dark', 'داكن']].map(([v, l]) =>
              `<button type="button" class="${theme === v ? 'active' : ''}" data-action="settings-theme" data-value="${v}">${esc(l)}</button>`).join('')}
          </div>
        </div>
        <div class="field" style="margin:0 0 12px">
          <label>شكل الأرقام في المبالغ والتواريخ</label>
          <div class="segmented">
            <button type="button" class="${state.settings.numeralStyle === 'latin' ? 'active' : ''}" data-action="settings-numerals" data-value="latin">0123 لاتينية</button>
            <button type="button" class="${state.settings.numeralStyle === 'arabic' ? 'active' : ''}" data-action="settings-numerals" data-value="arabic">٠١٢٣ عربية</button>
          </div>
        </div>
        ${settingRow({ ic: 'moon', title: 'التقويم الهجري الثانوي', sub: state.settings.hijriEnabled ? 'يظهر تحت التاريخ الميلادي' : 'مخفي', action: 'settings-hijri', right: badge(state.settings.hijriEnabled ? 'مفعّل' : 'مخفي', state.settings.hijriEnabled ? 'green' : 'gray') })}
        ${settingRow({ ic: 'alarm', title: 'صمام الأمان الأسبوعي', sub: state.settings.safetyValve, action: 'settings-valve' })}
        ${settingRow({ ic: 'clock', title: 'وقت المراجعة اليومية', sub: Dates.formatTime(state.settings.reviewTimeMin), action: 'settings-review-time' })}
        ${settingRow({ ic: 'debt', title: 'التنبيه قبل استحقاق الدين', sub: `${state.settings.debtAlertDays} يوم`, action: 'settings-debt-days' })}
        ${settingRow({ ic: 'wallet', title: 'ميزانية المصروف الشهري', sub: state.settings.budgetEnabled ? `${Money.format(state.settings.budgetAmountCents)} • تنبيه ${state.settings.budgetAlertPercent}%` : 'غير مفعّلة', action: 'tx-budget' })}
      `)}
    </div>`
    + `<div class="settings-group">${notificationsCard()}</div>`
    + `<div class="settings-group">${pinCard()}</div>`
    + `<div class="settings-group">${backupCard()}</div>`
    + `<div class="settings-group">${syncCard()}</div>`
    + `<div class="settings-group">
      ${card(`
        ${settingRow({ ic: 'print', title: 'طباعة الشاشة الحالية / حفظ PDF', sub: 'مستند عربي منسق للطباعة — اختر «حفظ كـ PDF» من نافذة الطباعة', action: 'print-view' })}
        ${settingRow({ ic: 'download', title: 'تطبيق أندرويد (APK)', sub: 'نفس التطبيق الأصلي لهواتف أندرويد', href: './download/Mazkirati2027-v1.1.0-debug.apk' })}
      `)}
    </div>`
    + `<div class="settings-group">
      ${card(`
        <div class="setting-row" style="cursor:default">
          <span class="sr-icon">${icon('info')}</span>
          <span class="sr-main"><span class="sr-title">بيانات التطبيق</span>
            <span class="sr-sub">${counts.goals} هدف • ${counts.tasks} مهمة • ${counts.transactions} معاملة • ${counts.debts} دين • ${counts.products} منتج • ${counts.notes} ملاحظة</span>
          </span>
        </div>
        <div class="setting-row" style="cursor:default">
          <span class="sr-icon">${icon('lock')}</span>
          <span class="sr-main"><span class="sr-title">الخصوصية</span><span class="sr-sub">كل شيء محلي في هذا المتصفح افتراضيًا — لا حساب ولا إرسال لأي خادم إلا إذا فعّلت المزامنة السحابية الاختيارية (تُرسل بيانات مشفّرة). أفرغ بيانات الموقع فتفقد البيانات، لذا صدّر نسخة احتياطية.</span></span>
        </div>
        <div class="setting-row" style="cursor:default">
          <span class="sr-icon">${icon('book')}</span>
          <span class="sr-main"><span class="sr-title">الإصدار</span><span class="sr-sub">${esc(APP_NAME)} للويب • ${esc(APP_VERSION)} • مصدر الخطة: الملفان المرفقان (PDF)</span></span>
        </div>
      `)}
    </div>`
    + `<details class="card" style="margin-top:12px">
        <summary class="row" style="cursor:pointer;font-weight:700">${icon('notes')} سجل التدقيق <span class="muted small" style="font-weight:400">(${state.audit.length} إدخال)</span></summary>
        <div style="margin-top:10px">
          ${audit.length ? audit.map(a => `
            <div class="audit-item">
              <div class="a-head">${badge(a.entityType, 'gray')}${badge(a.action, 'blue')}<span class="a-time">${esc(Dates.timestamp(a.createdAt))}</span></div>
              <div class="a-details">${esc(a.details)}</div>
            </div>`).join('') : '<p class="muted small">لا إدخالات.</p>'}
        </div>
      </details>`;
}

// =====================================================================
// جدول المسارات
// =====================================================================
const ROUTES = {
  home: viewHome,
  tasks: viewTasks,
  calendar: viewCalendar,
  finance: viewFinance,
  debts: viewDebts,
  shop: viewShop,
  habits: viewHabits,
  emergency: viewEmergency,
  notes: viewNotes,
  reports: viewReports,
  plan: viewPlan,
  more: viewMore,
  settings: viewSettings
};

// =====================================================================
// أدوات النوافذ والنماذج
// =====================================================================
const ACTIONS = {};
const FORMS = {};
const CHANGES = {};

function report(res, msg = '') {
  if (!res || res.ok === false) {
    toast(res?.error || 'تعذر إتمام العملية', 'err');
    return false;
  }
  if (msg) toast(msg, 'ok');
  return true;
}

function handleResult(res, msg) {
  if (!report(res, msg)) return false;
  closeSheet();
  return true;
}

function formButtons(submitText, extra = '') {
  return `<div class="row" style="margin-top:8px;gap:8px">
    <button type="button" class="btn ghost" data-sheet-close>إلغاء</button>
    ${extra}
    <button type="submit" class="btn grow">${esc(submitText)}</button>
  </div>`;
}

// ------------------------------ المهام ------------------------------
function sheetTask(task = null, presetDay = null) {
  const t = task || {};
  const logs = task ? state.postponeLogs.filter(l => l.taskId === task.id).sort((a, b) => b.createdAt - a.createdAt) : [];
  openSheet({
    title: task ? 'تعديل المهمة' : 'مهمة جديدة',
    body: `<form data-form="task" data-id="${t.id || ''}">
      ${textField('title', t.title, 'عنوان المهمة', { required: true })}
      ${areaField('description', t.description, 'الوصف (اختياري)', 2)}
      <div class="row-2">
        ${dateField('dueDate', t.dueDate ?? presetDay ?? TODAY, 'تاريخ الاستحقاق')}
        ${dateField('startDate', t.startDate ?? t.dueDate ?? presetDay ?? TODAY, 'تاريخ البداية')}
      </div>
      <div class="row-2">
        ${timeField('dueTime', t.dueTime ?? null, 'وقت التنفيذ (اختياري)')}
        ${numberField('reminderMinutes', t.reminderMinutes ?? 15, 'التذكير قبل (دقيقة)', { min: 0, max: 240 })}
      </div>
      <label class="check"><input type="checkbox" name="reminderEnabled" ${t.reminderEnabled ? 'checked' : ''}> إرسال تذكير للمهمة في وقتها</label>
      <div class="row-2">
        ${selectField('period', 'الفترة', opts(TASK_PERIODS, t.period || 'غير محدد'))}
        ${selectField('priority', 'الأولوية', opts([1, 2, 3].map(p => ({ value: p, label: PRIORITIES[p - 1] })), t.priority || 2))}
      </div>
      ${selectField('status', 'الحالة', opts(TASK_STATUSES, t.status || 'لم يبدأ'))}
      ${areaField('notes', t.notes, 'ملاحظات', 2)}
      <label class="check"><input type="checkbox" name="isFixed" ${t.isFixed ? 'checked' : ''}> كتلة ثابتة محمية</label>
      <div class="form-note">يصلك التذكير والتطبيق مفتوح، أو في الخلفية إن دعم المتصفح «المزامنة الدورية». يحتاج التذكير إلى وقت تنفيذ. لا تُلغى المهام تلقائيًا، والطوارئ لا تنقلها إلا بخيارك وسبب مكتوب.</div>
      ${logs.length ? `<details class="form-note" style="margin-top:10px">
        <summary style="cursor:pointer;font-weight:700">سجل التأجيل (${logs.length})</summary>
        ${logs.slice(0, 8).map(l => `<div class="tiny" style="margin-top:6px">${esc(Dates.formatShort(l.oldDate))} ← ${esc(Dates.formatShort(l.newDate))}${l.toSafetyValve ? ' (صمام الأمان)' : ''} — ${esc(l.reason)}</div>`).join('')}
      </details>` : ''}
      ${formButtons(task ? 'حفظ' : 'إضافة المهمة')}
    </form>`
  });
}

function sheetPostpone(task) {
  openSheet({
    title: 'تأجيل المهمة',
    body: `<form data-form="postpone" data-id="${task.id}" id="postpone-form">
      <div class="form-note">«${esc(task.title)}» — الاستحقاق الحالي: ${esc(Dates.formatShort(task.dueDate))}</div>
      <div class="row wrap" style="margin-bottom:10px;gap:6px">
        <button type="button" class="chip" data-action="postpone-quick" data-value="thu">مساء الخميس</button>
        <button type="button" class="chip" data-action="postpone-quick" data-value="fri">ساعتان من عطلة الجمعة</button>
      </div>
      ${dateField('newDate', task.dueDate + 1, 'التاريخ الجديد')}
      ${areaField('reason', '', 'سبب التأجيل (إلزامي)', 2, 'مثال: عطل صيانة مستعجل في المحل')}
      <div class="form-note warn">لا تُنقل المهمة دون سبب مكتوب، ويُسجّل التأجيل في سجل التدقيق.</div>
      ${formButtons('تأجيل المهمة')}
    </form>`
  });
}

// ------------------------------ المال ------------------------------
function sheetTransaction(tx = null, presetKind = '') {
  const t = tx || {};
  const linked = t.linkedPaymentId != null;
  const kind = t.kind || presetKind || 'مصروف';
  const cats = state.categories.filter(c => !c.isArchived).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const catOptions = kind === 'دخل'
    ? opts(INCOME_TYPES, t.category || '')
    : opts(cats.map(c => c.name), t.category || '');
  const dialog = openSheet({
    title: tx ? (linked ? 'معاملة مرتبطة بدين' : 'تعديل المعاملة') : 'معاملة مالية جديدة',
    body: `<form data-form="tx" data-id="${t.id || ''}" id="tx-form">
      ${linked ? `<div class="form-note warn">${icon('lock')} مرتبطة بدفعة دين: المبلغ والنوع والتاريخ والنطاق محمية منعًا للاحتساب المزدوج. يمكن تعديل التصنيف والملاحظة فقط.</div>` : ''}
      <div class="field">
        <label>النوع</label>
        <div class="segmented">
          <button type="button" class="${kind === 'دخل' ? 'active' : ''}" data-action="tx-set-kind" data-value="دخل" ${linked ? 'disabled' : ''}>دخل</button>
          <button type="button" class="${kind === 'مصروف' ? 'active' : ''}" data-action="tx-set-kind" data-value="مصروف" ${linked ? 'disabled' : ''}>مصروف</button>
        </div>
        <input type="hidden" name="kind" value="${attr(kind)}">
      </div>
      ${moneyField('amount', t.amount, 'المبلغ (دج)')}
      <div class="money-preview tiny" data-money-preview></div>
      <div id="tx-cat-field">${selectField('category', kind === 'دخل' ? 'نوع الدخل' : 'التصنيف', catOptions)}</div>
      <div class="row-2">
        ${selectField('scope', 'النطاق', opts(SCOPES, t.scope || 'شخصي'))}
        ${dateField('date', t.date ?? TODAY, 'التاريخ')}
      </div>
      <div class="row-2">
        ${selectField('paymentMethod', 'طريقة الدفع', opts(PAYMENT_METHODS, t.paymentMethod || 'نقدًا'))}
        <div data-exp-field ${kind === 'دخل' ? 'style="display:none"' : ''}>
          ${selectField('expenseType', 'نوع المصروف', opts(EXPENSE_TYPES, t.expenseType || 'مصروف عادي'))}
        </div>
      </div>
      ${textField('sourceName', t.sourceName, 'المصدر / الجهة (اختياري)', { placeholder: 'مثال: زبون، صيدلية...' })}
      ${areaField('note', t.note, 'ملاحظة', 2)}
      ${formButtons(tx ? 'حفظ' : 'إضافة المعاملة')}
    </form>`
  });
  if (linked && dialog) {
    const form = dialog.querySelector('#tx-form');
    for (const n of ['amount', 'date', 'scope']) {
      const el = form.elements[n];
      if (el) el.disabled = true;
    }
  }
  if (dialog) {
    const amount = dialog.querySelector('[name="amount"]');
    if (amount) amount.dataset.input = 'money-preview';
  }
}

function sheetCategories() {
  const all = [...state.categories].sort((a, b) => (a.isArchived ? 1 : 0) - (b.isArchived ? 1 : 0) || (a.sortOrder || 0) - (b.sortOrder || 0));
  openSheet({
    title: 'تصنيفات المصروف',
    body: `<button type="button" class="btn small block" data-action="category-new" style="margin-bottom:10px">${icon('plus')} تصنيف جديد</button>
      <div class="list">
        ${all.map(c => `<div class="list-item">
          <div class="li-main">
            <div class="li-title">${esc(c.name)} ${c.isDefault ? badge('افتراضي', 'gray') : ''} ${c.isArchived ? badge('مؤرشف', 'red') : ''}</div>
          </div>
          <div class="li-actions">
            ${iconAction('edit', 'category-edit', c.id, 'إعادة تسمية')}
            ${c.isArchived
              ? iconAction('restore', 'category-restore', c.id, 'استعادة')
              : c.isDefault ? '' : iconAction('archive', 'category-archive', c.id, 'أرشفة')}
          </div>
        </div>`).join('')}
      </div>
      <div class="form-note" style="margin-top:10px">التصنيفات الافتراضية لا تُؤرشف، لكن يمكن إعادة تسميتها. أرشفة التصنيف لا تحذف معاملاته.</div>`
  });
}

function sheetCategory(cat = null) {
  openSheet({
    title: cat ? 'إعادة تسمية التصنيف' : 'تصنيف جديد',
    body: `<form data-form="category" data-id="${cat?.id || ''}">
      ${textField('name', cat?.name || '', 'اسم التصنيف', { required: true })}
      ${formButtons(cat ? 'حفظ' : 'إضافة')}
    </form>`
  });
}

function sheetBudget() {
  const s = state.settings;
  openSheet({
    title: 'ميزانية المصروف الشهري',
    body: `<form data-form="budget">
      <label class="check"><input type="checkbox" name="enabled" ${s.budgetEnabled ? 'checked' : ''}> تفعيل الميزانية والتنبيه</label>
      ${moneyField('amount', s.budgetAmountCents, 'مبلغ الميزانية الشهرية', { required: false })}
      ${numberField('percent', s.budgetAlertPercent, 'نسبة التنبيه %', { min: 10, max: 100, required: true })}
      <div class="form-note">تُحسب الميزانية على المصروف الشخصي خلال الشهر المعروض.</div>
      ${formButtons('حفظ')}
    </form>`
  });
}

Object.assign(FORMS, {
  task(form, fd) {
    handleResult(store.saveTask({
      id: Number(form.dataset.id) || 0,
      title: fd.get('title'),
      description: fd.get('description'),
      dueDate: fd.get('dueDate'),
      startDate: fd.get('startDate'),
      period: fd.get('period'),
      priority: Number(fd.get('priority')),
      status: fd.get('status'),
      notes: fd.get('notes'),
      isFixed: fd.get('isFixed') === 'on',
      dueTime: fd.get('dueTime') || null,
      reminderEnabled: fd.get('reminderEnabled') === 'on',
      reminderMinutes: Number(fd.get('reminderMinutes')) || 0
    }), 'تم حفظ المهمة');
  },

  postpone(form, fd) {
    handleResult(store.postponeTask(Number(form.dataset.id), fd.get('newDate'), fd.get('reason')), 'تم تأجيل المهمة');
  },

  tx(form, fd) {
    const id = Number(form.dataset.id) || 0;
    const old = id ? state.transactions.find(t => t.id === id) : null;
    const linked = old && old.linkedPaymentId != null;
    const payload = linked
      ? { id, category: fd.get('category'), note: fd.get('note') }
      : {
        id, kind: fd.get('kind'), amount: fd.get('amount'), category: fd.get('category'),
        scope: fd.get('scope'), date: fd.get('date'), paymentMethod: fd.get('paymentMethod'),
        expenseType: fd.get('expenseType') || '', sourceName: fd.get('sourceName'), note: fd.get('note')
      };
    handleResult(store.saveTransaction(payload), 'تم حفظ المعاملة');
  },

  category(form, fd) {
    const res = store.saveCategory({ id: Number(form.dataset.id) || 0, name: fd.get('name') });
    if (res.ok === false) {
      toast(res.error, 'err');
      return;
    }
    closeSheet();
    toast('تم حفظ التصنيف', 'ok');
    sheetCategories();
  },

  budget(form, fd) {
    const enabled = fd.get('enabled') === 'on';
    const amount = enabled ? Money.parse(String(fd.get('amount') || '')) : 0;
    if (enabled && amount == null) {
      toast('أدخل مبلغ ميزانية صالحًا أكبر من صفر', 'err');
      return;
    }
    handleResult(store.setBudget(enabled, amount || 0, Number(fd.get('percent'))), enabled ? 'تم تفعيل الميزانية' : 'أُلغيت الميزانية');
  }
});

Object.assign(ACTIONS, {
  'task-new': (id, value) => sheetTask(null, value ? Number(value) : null),
  'task-edit': id => {
    const t = state.tasks.find(x => x.id === id);
    if (t) sheetTask(t);
  },
  'task-toggle': id => store.toggleTask(id),
  'task-postpone': id => {
    const t = state.tasks.find(x => x.id === id);
    if (t) sheetPostpone(t);
  },
  'task-delete': async id => {
    const t = state.tasks.find(x => x.id === id);
    if (!t) return;
    const okDelete = await confirmSheet({
      title: 'حذف المهمة',
      message: `سيتم حذف «${t.title}». سجل التأجيل المرتبط يبقى محفوظًا.`,
      confirmText: 'حذف',
      danger: true
    });
    if (okDelete) report(store.deleteTask(id));
  },
  'task-filter': (id, value) => {
    view.taskFilter = value;
    render();
  },
  'postpone-quick': (id, value) => {
    const option = value === 'fri' ? 'ساعتان من عطلة الجمعة' : 'مساء الخميس';
    const slot = Dates.safetyValveSlot(option, TODAY, Dates.nowMinutes());
    const input = document.querySelector('#postpone-form [name="newDate"]');
    if (input) input.value = isoDate(slot.day);
    toast(`${option}: ${Dates.formatShort(slot.day)} ${Dates.formatTime(slot.time)}`);
  },

  'tx-new': (id, value) => sheetTransaction(null, value || ''),
  'tx-edit': id => {
    const t = state.transactions.find(x => x.id === id);
    if (t) sheetTransaction(t);
  },
  'tx-delete': async id => {
    const t = state.transactions.find(x => x.id === id);
    if (!t) return;
    const okDelete = await confirmSheet({
      title: 'حذف المعاملة',
      message: `سيتم حذف ${t.kind} «${t.category}» بمبلغ ${Money.format(t.amount)}.`,
      confirmText: 'حذف',
      danger: true
    });
    if (okDelete) report(store.deleteTransaction(id));
  },
  'tx-categories': () => sheetCategories(),
  'tx-budget': () => sheetBudget(),
  'finance-scope': (id, value) => {
    view.financeScope = value;
    render();
  },
  'finance-month': (id, value) => {
    const p = fromEpochDay(TODAY);
    const base = view.financeYm || `${p.y}-${String(p.m).padStart(2, '0')}`;
    if (value === 'today') view.financeYm = null;
    else view.financeYm = C.shiftYm(base, value === 'next' ? 1 : -1);
    render();
  },
  'category-new': () => sheetCategory(null),
  'category-edit': id => {
    const c = state.categories.find(x => x.id === id);
    if (c) sheetCategory(c);
  },
  'category-archive': id => {
    if (report(store.setCategoryArchived(id, true))) {
      closeSheet();
      sheetCategories();
    }
  },
  'category-restore': id => {
    if (report(store.setCategoryArchived(id, false))) {
      closeSheet();
      sheetCategories();
    }
  },

  'tx-set-kind': (id, kind, el) => {
    const form = el.closest('form');
    if (!form) return;
    form.querySelector('[name="kind"]').value = kind;
    form.querySelectorAll('.segmented button').forEach(b => b.classList.toggle('active', b.dataset.value === kind));
    const catField = form.querySelector('#tx-cat-field');
    const cats = state.categories.filter(c => !c.isArchived).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    catField.innerHTML = selectField(
      'category',
      kind === 'دخل' ? 'نوع الدخل' : 'التصنيف',
      kind === 'دخل' ? opts(INCOME_TYPES, '') : opts(cats.map(c => c.name), '')
    );
    const expField = form.querySelector('[data-exp-field]');
    if (expField) expField.style.display = kind === 'مصروف' ? '' : 'none';
  }
});

// =====================================================================
// الديون
// =====================================================================
function sheetDebt(debt = null) {
  const d = debt || {};
  openSheet({
    title: debt ? 'تعديل الدين' : 'دين جديد',
    body: `<form data-form="debt" data-id="${d.id || ''}">
      ${selectField('direction', 'الاتجاه', opts(DEBT_DIRECTIONS, d.direction || 'عليّ'))}
      ${textField('personName', d.personName, 'اسم الشخص أو الجهة', { required: true })}
      ${selectField('debtType', 'النوع', opts(DEBT_TYPES, d.debtType || DEBT_TYPES[0]))}
      ${moneyField('originalAmount', d.originalAmount, 'المبلغ الأصلي (دج)')}
      <div class="row-2">
        ${dateField('dateRegistered', d.dateRegistered ?? TODAY, 'تاريخ التسجيل')}
        ${dateField('dueDate', d.dueDate ?? null, 'تاريخ الاستحقاق (اختياري)', { required: false })}
      </div>
      ${selectField('paymentMethod', 'طريقة الدفع', opts(PAYMENT_METHODS, d.paymentMethod || 'نقدًا'))}
      ${areaField('notes', d.notes, 'ملاحظات', 2)}
      ${debt ? '<div class="form-note">لا يمكن جعل المبلغ الأصلي أقل من مجموع الدفعات المسجلة.</div>' : ''}
      ${formButtons(debt ? 'حفظ' : 'إضافة الدين')}
    </form>`
  });
}

function sheetPayment(debt) {
  const s = C.debtStats(debt, state.debtPayments, TODAY);
  openSheet({
    title: debt.direction === 'عليّ' ? 'تسجيل سداد' : 'تسجيل تحصيل',
    body: `<form data-form="payment" data-id="${debt.id}">
      <div class="form-note">${esc(debt.personName)} • المتبقي: ${Money.format(s.remaining)} (${esc(s.status)})</div>
      ${moneyField('amount', null, 'مبلغ الدفعة (دج)')}
      ${dateField('date', TODAY, 'تاريخ الدفعة')}
      ${textField('note', '', 'ملاحظة (اختياري)')}
      <label class="check"><input type="checkbox" name="createLinkedTx" checked> إنشاء معاملة مالية مرتبطة (مرة واحدة فقط)</label>
      ${selectField('paymentMethod', 'طريقة الدفع', opts(PAYMENT_METHODS, 'نقدًا'))}
      <div class="form-note warn">إن فعّلت المعاملة المرتبطة فلا تسجّل نفس الدفعة مرة أخرى في شاشة المال، لتفادي الاحتساب المزدوج. الدفعة لا يمكن حذفها بعد الحفظ.</div>
      ${formButtons('تسجيل الدفعة')}
    </form>`
  });
}

// =====================================================================
// المحل
// =====================================================================
function sheetProduct(product = null, preset = null) {
  const p = product || preset || {};
  openSheet({
    title: product ? 'تعديل المنتج' : 'منتج جديد',
    body: `<form data-form="product" data-id="${p.id || ''}">
      ${textField('name', p.name, 'اسم المنتج', { required: true })}
      <div class="row-2">
        ${selectField('category', 'التصنيف', opts(PRODUCT_CATEGORIES, p.category || PRODUCT_CATEGORIES[1]))}
        ${textField('sku', p.sku, 'الرمز / SKU (اختياري)')}
      </div>
      ${textField('barcode', p.barcode, 'الباركود (اختياري)', { placeholder: 'امسحه من زر «مسح باركود» في شاشة المحل أو اكتبه' })}
      <div class="row-2">
        ${moneyField('costPrice', p.costPrice, 'سعر التكلفة', { required: false })}
        ${moneyField('salePrice', p.salePrice, 'سعر البيع', { required: false })}
      </div>
      <div class="row-2">
        ${numberField('stockQty', p.stockQty ?? 0, 'الكمية في المخزون', { min: 0 })}
        ${numberField('minStock', p.minStock ?? 2, 'حد التنبيه', { min: 0 })}
      </div>
      ${areaField('notes', p.notes, 'ملاحظات', 2)}
      <label class="check"><input type="checkbox" name="isActive" ${p.isActive === false ? '' : 'checked'}> المنتج نشط</label>
      ${formButtons(product ? 'حفظ' : 'إضافة المنتج')}
    </form>`
  });
}

let scannerStream = null;
let scannerTimer = 0;

function stopBarcodeCamera() {
  if (scannerTimer) { clearInterval(scannerTimer); scannerTimer = 0; }
  if (scannerStream) {
    try { scannerStream.getTracks().forEach(t => t.stop()); } catch (e) { /* تجاهل */ }
    scannerStream = null;
  }
  const video = document.getElementById('scan-video');
  if (video) {
    try { video.pause(); video.srcObject = null; } catch (e) { /* تجاهل */ }
  }
}

function findProductByCode(code) {
  const c = String(code || '').trim();
  if (!c) return null;
  return state.products.find(p => (p.barcode && String(p.barcode) === c) || (p.sku && String(p.sku) === c)) || null;
}

function barcodeFound(code) {
  stopBarcodeCamera();
  const c = String(code || '').trim();
  if (!c) {
    toast('اكتب رمز الباركود أولًا', 'err');
    return;
  }
  const p = findProductByCode(c);
  if (p) {
    openSheet({
      title: 'تم العثور على المنتج',
      body: `<div class="barcode-result">
        <div class="row between"><b>${esc(p.name)}</b> ${badge(p.category, 'gray')}</div>
        <div class="kpi-line"><span class="k">الرمز</span><span class="v">${esc(c)}</span></div>
        <div class="kpi-line"><span class="k">المتوفر</span><span class="v ${p.stockQty <= p.minStock ? 'neg' : ''}">${p.stockQty} قطعة</span></div>
        <div class="kpi-line"><span class="k">سعر البيع</span><span class="v">${Money.format(p.salePrice)}</span></div>
      </div>
      <div class="inline-actions" style="margin-top:10px">
        <button type="button" class="btn small" data-action="op-new-product" data-id="${p.id}">${icon('plus')} عملية بيع / تصليح</button>
        <button type="button" class="btn small ghost" data-action="product-edit" data-id="${p.id}">تعديل المنتج</button>
        <button type="button" class="btn small ghost" data-action="barcode-scan">مسح رمز آخر</button>
      </div>`
    });
    return;
  }
  openSheet({
    title: 'لم يُعثر على منتج',
    body: `<p class="small">لا يوجد منتج في المخزون بالرمز <b>${esc(c)}</b>.</p>
      <div class="inline-actions" style="margin-top:10px">
        <button type="button" class="btn small" data-action="product-new-barcode" data-value="${attr(c)}">${icon('plus')} إضافة منتج بهذا الباركود</button>
        <button type="button" class="btn small ghost" data-action="barcode-scan">مسح رمز آخر</button>
      </div>`
  });
}

function sheetBarcodeScanner() {
  stopBarcodeCamera();
  const dialog = openSheet({
    title: 'مسح باركود',
    body: `<div id="scan-box">
      <div class="field">
        <label>رمز المنتج (باركود أو SKU)</label>
        <div class="row" style="gap:6px">
          <input class="input" id="scan-manual" name="scan-manual" inputmode="text" autocomplete="off" placeholder="مثال: 6131234567890">
          <button type="button" class="btn small" data-action="barcode-lookup">بحث</button>
        </div>
      </div>
      <div class="scan-video-wrap" id="scan-video-wrap" hidden>
        <video id="scan-video" playsinline muted></video>
      </div>
      <div class="form-note" id="scan-status" role="status"></div>
      <div class="inline-actions" style="margin-top:8px">
        <button type="button" class="btn small" data-action="barcode-camera">${icon('search')} تشغيل الكاميرا</button>
        <button type="button" class="btn small ghost" data-action="barcode-stop">إيقاف الكاميرا</button>
      </div>
      <div class="form-note">قراءة الباركود بالكاميرا تحتاج متصفحًا يدعم BarcodeDetector (كروم/أندرويد غالبًا) وفتح التطبيق عبر HTTPS أو localhost. يمكنك دائمًا كتابة الرمز يدويًا.</div>
    </div>`
  });
  if (dialog) dialog.addEventListener('close', stopBarcodeCamera);
}

function sheetOperation(op = null, presetProductId = null) {
  const o = op || {};
  const products = state.products.filter(p => p.isActive || p.id === o.productId);
  const selectedProduct = o.productId ?? presetProductId;
  openSheet({
    title: op ? 'تعديل العملية' : 'عملية بيع/تصليح جديدة',
    body: `<form data-form="operation" data-id="${o.id || ''}" id="op-form">
      <div class="row-2">
        ${selectField('type', 'النوع', opts(OPERATION_TYPES, o.type || 'بيع'))}
        ${dateField('date', o.date ?? TODAY, 'التاريخ')}
      </div>
      <div class="field">
        <label>من المخزون (اختياري)</label>
        <select class="input" name="productId" data-change="op-product">
          <option value="">بدون منتج (يدوي)</option>
          ${products.map(p => `<option value="${p.id}" ${selectedProduct === p.id ? 'selected' : ''}>${esc(p.name)} (متوفر ${p.stockQty})</option>`).join('')}
        </select>
      </div>
      ${textField('itemName', o.itemName, 'اسم السلعة أو وصف التصليح', { required: true })}
      <div class="row-3">
        ${numberField('quantity', o.quantity ?? 1, 'الكمية', { min: 1, required: true })}
        ${moneyField('unitPrice', o.unitPrice, 'سعر الوحدة', { required: false })}
        ${moneyField('unitCost', o.unitCost, 'تكلفة الوحدة', { required: false })}
      </div>
      ${moneyField('additionalCost', o.additionalCost, 'تكلفة إضافية (قطع...)', { required: false })}
      <div class="op-preview" id="op-preview"></div>
      ${textField('partsNote', o.partsNote, 'قطع مستعملة / ملاحظة الصيانة')}
      ${textField('customerName', o.customerName, 'اسم الزبون (اختياري)')}
      ${selectField('paymentMethod', 'طريقة الدفع', opts(PAYMENT_METHODS, o.paymentMethod || 'نقدًا'))}
      ${areaField('note', o.note, 'ملاحظة', 2)}
      <div class="form-note">هذه العملية لا تُنشئ معاملة مالية تلقائيًا؛ سجّل المقبوض في شاشة المال إن أردت.</div>
      ${formButtons(op ? 'حفظ' : 'تسجيل العملية')}
    </form>`
  });
  const form = document.getElementById('op-form');
  updateOpPreview(form);
  if (presetProductId != null && !op) {
    const sel = form?.elements.productId;
    if (sel) {
      sel.value = String(presetProductId);
      CHANGES['op-product'](sel);
    }
  }
}

function updateOpPreview(form) {
  if (!form) return;
  const box = form.querySelector('#op-preview');
  if (!box) return;
  const qty = Math.max(1, Number(form.elements.quantity?.value || 1));
  const price = parseMoneyOrZero(form.elements.unitPrice?.value);
  const cost = parseMoneyOrZero(form.elements.unitCost?.value);
  const add = parseMoneyOrZero(form.elements.additionalCost?.value);
  const { totalAmount, totalCost, profit } = C.operationTotals(price, cost, qty, add);
  box.innerHTML = `<span>المبلغ: <b>${Money.format(totalAmount)}</b></span>
    <span>التكلفة: <b>${Money.format(totalCost)}</b></span>
    <span>الربح: <b>${Money.format(profit)}</b></span>`;
}

/** يحوّل نص مبلغ إلى سنتيم، والفراغ/الخطأ إلى صفر (للمعاينة فقط) */
function parseMoneyOrZero(v) {
  const s = String(v ?? '').trim();
  if (!s) return 0;
  const n = Money.parse(s);
  if (n != null) return n;
  // نقبل 0 صراحة
  return 0;
}

// =====================================================================
// العادات
// =====================================================================
function sheetHabit(habit = null) {
  const h = habit || {};
  openSheet({
    title: habit ? 'تعديل العادة' : 'عادة جديدة',
    body: `<form data-form="habit" data-id="${h.id || ''}">
      ${textField('title', h.title, 'اسم العادة', { required: true })}
      ${areaField('description', h.description, 'وصف مختصر', 2)}
      <label class="check"><input type="checkbox" name="isFixed" ${h.isFixed ? 'checked' : ''}> عادة ثابتة محمية</label>
      ${habit ? `<input type="hidden" name="isActive" value="${h.isActive ? '1' : '0'}">` : ''}
      ${formButtons(habit ? 'حفظ' : 'إضافة العادة')}
    </form>`
  });
}

// =====================================================================
// الطوارئ
// =====================================================================
function sheetEmergency(e = null) {
  const x = e || {};
  openSheet({
    title: e ? 'تعديل العمل الطارئ' : 'تسجيل عمل طارئ',
    body: `<form data-form="emergency" data-id="${x.id || ''}">
      ${textField('title', x.title, 'عنوان العمل الطارئ', { required: true })}
      <div class="row-2">
        ${selectField('type', 'النوع', opts(EMERGENCY_TYPES, x.type || EMERGENCY_TYPES[0]))}
        ${selectField('urgency', 'الاستعجال', opts(URGENCIES, x.urgency || 'عاجل'))}
      </div>
      <div class="row-2">
        ${dateField('dueDate', x.dueDate ?? TODAY, 'تاريخ الاستحقاق')}
        ${timeField('dueTime', x.dueTime ?? null, 'الوقت (اختياري)')}
      </div>
      <div class="row-2">
        ${numberField('expectedDurationMin', x.expectedDurationMin ?? 60, 'المدة المتوقعة (دقيقة)', { min: 1, max: 1440, required: true })}
        ${e ? selectField('status', 'الحالة', opts(EMERGENCY_STATUSES, x.status)) : ''}
      </div>
      ${areaField('description', x.description, 'تفاصيل (اختياري)', 2)}
      <div class="form-note">الطوارئ لا تُلغي المهام ولا تنقلها تلقائيًا؛ أنت من يقرر إعادة الجدولة بسبب مكتوب.</div>
      ${formButtons(e ? 'حفظ' : 'تسجيل')}
    </form>`
  });
}

function sheetCompleteEmergency(e) {
  openSheet({
    title: 'إنجاز العمل الطارئ',
    body: `<form data-form="emergency-complete" data-id="${e.id}">
      <div class="form-note">«${esc(e.title)}»</div>
      ${areaField('outcome', '', 'النتيجة / ما تم إنجازه', 2)}
      ${numberField('actualDurationMin', '', 'الوقت الفعلي (دقيقة، اختياري)', { min: 0, max: 1440 })}
      ${formButtons('تأكيد الإنجاز')}
    </form>`
  });
}

function sheetReschedule(e) {
  const o = C.emergencyRescheduleOptions(TODAY, Dates.nowMinutes(), state.settings.safetyValve);
  openSheet({
    title: 'إعادة جدولة العمل الطارئ',
    body: `<form data-form="reschedule" data-id="${e.id}" id="resched-form">
      <div class="form-note">«${esc(e.title)}» — الموعد الحالي: ${esc(Dates.formatShort(e.dueDate))}${e.dueTime != null ? ' ' + esc(Dates.formatTime(e.dueTime)) : ''}</div>
      <div class="field">
        <label>خيارات سريعة (القرار لك)</label>
        <div class="row wrap" style="gap:6px">
          <button type="button" class="chip" data-action="resched-option" data-value="flex">النافذة المرنة: ${esc(Dates.formatShort(o.flex.day))} ${esc(Dates.formatTime(o.flex.time))}</button>
          <button type="button" class="chip" data-action="resched-option" data-value="thu">مساء الخميس: ${esc(Dates.formatShort(o.thu.day))} 9:00 م</button>
          <button type="button" class="chip" data-action="resched-option" data-value="fri">عطلة الجمعة: ${esc(Dates.formatShort(o.fri.day))} 10:00 ص</button>
        </div>
      </div>
      <div class="row-2">
        ${dateField('newDate', e.dueDate >= TODAY ? e.dueDate : TODAY, 'الموعد الجديد')}
        ${timeField('newTime', e.dueTime, 'الوقت الجديد')}
      </div>
      ${areaField('reason', '', 'سبب إعادة الجدولة (إلزامي)', 2)}
      <div class="form-note warn">لا نقل تلقائي ولا إلغاء للمهمة المرتبطة. يُسجّل القرار في سجل التدقيق.</div>
      ${formButtons('تأكيد إعادة الجدولة')}
    </form>`
  });
}

// =====================================================================
// الجدول الأسبوعي والإشعارات
// =====================================================================
function sheetSchedule(item = null, presetDay = 0) {
  const s = item || {};
  const dayIndex = s.dayIndex ?? presetDay;
  const goalOptions = '<option value="">بدون هدف</option>' + [...state.goals]
    .sort((a, b) => (a.year - b.year) || (a.quarter - b.quarter) || ((a.month || 0) - (b.month || 0)) || (a.priority - b.priority))
    .map(g => `<option value="${g.id}" ${Number(s.goalId) === g.id ? 'selected' : ''}>${esc(g.title)} — ${esc(g.field)}${g.month ? ' • ' + esc(MONTHS[g.month - 1]) : ' • سنوي'}</option>`).join('');
  openSheet({
    title: item ? 'تعديل بند الجدول' : 'بند جديد في الجدول',
    body: `<form data-form="schedule" data-id="${s.id || ''}">
      <div class="row-2">
        ${selectField('dayIndex', 'اليوم', opts(DAYS_AR.map((d, i) => ({ value: i, label: d })), dayIndex))}
        ${selectField('period', 'الفترة', opts(PERIODS, s.period || PERIODS[0]))}
      </div>
      ${textField('title', s.title, 'عنوان البند', { required: true, placeholder: 'مثال: مراجعة مبيعات اليوم' })}
      ${areaField('description', s.description, 'وصف مختصر (اختياري)', 2)}
      <div class="row-2">
        ${timeField('startMin', s.startMin ?? 480, 'من')}
        ${timeField('endMin', s.endMin ?? 600, 'إلى')}
      </div>
      ${selectField('goalId', 'ربط البند بهدف (اختياري)', goalOptions)}
      <label class="check"><input type="checkbox" name="autoTask" ${s.autoTask ? 'checked' : ''}> إنشاء مهمة تلقائية في يوم هذا البند</label>
      <div class="row-2">
        ${numberField('remindBeforeMin', s.remindBeforeMin ?? 10, 'التذكير قبل بداية البند (دقيقة)', { min: 0, max: 240 })}
        <div class="field" style="display:flex;align-items:flex-end">
          <label class="check" style="margin:0 0 8px"><input type="checkbox" name="remindEnabled" ${s.remindEnabled ? 'checked' : ''}> تذكير عند وقت البند</label>
        </div>
      </div>
      <label class="check"><input type="checkbox" name="isFixed" ${s.isFixed ? 'checked' : ''}> كتلة ثابتة محمية</label>
      <label class="check"><input type="checkbox" name="isActive" ${s.isActive === false ? '' : 'checked'}> بند نشط</label>
      <div class="form-note">المهمة التلقائية تُنشأ لليوم الحالي عند تفعيل البند وتتحدث معه، وتُزال إن كانت غير مكتملة عند حذف البند أو إيقافه. لا نقل تلقائي للكتل الثابتة. المهام التلقائية المرتبطة ببند لا ترسل تذكيرًا مكررًا (يكفي تذكير البند).</div>
      ${formButtons(item ? 'حفظ' : 'إضافة البند')}
    </form>`
  });
}

function sheetNotifyTime() {
  openSheet({
    title: 'وقت التذكير اليومي',
    body: `<form data-form="notify-time">
      ${timeField('time', state.settings.notifyTimeMin, 'الوقت')}
      <div class="form-note">يُرسل تذكير واحد في اليوم (مرة واحدة) بالمهام والأعمال الطارئة والديون القريبة، بعد هذا الوقت.</div>
      ${formButtons('حفظ')}
    </form>`
  });
}

Object.assign(FORMS, {
  schedule(form, fd) {
    handleResult(store.saveScheduleItem({
      id: Number(form.dataset.id) || 0,
      dayIndex: Number(fd.get('dayIndex')),
      period: fd.get('period'),
      title: fd.get('title'),
      description: fd.get('description'),
      startMin: parseHM(fd.get('startMin')),
      endMin: parseHM(fd.get('endMin')),
      isFixed: fd.get('isFixed') === 'on',
      isActive: fd.get('isActive') === 'on',
      goalId: fd.get('goalId') || null,
      autoTask: fd.get('autoTask') === 'on',
      remindEnabled: fd.get('remindEnabled') === 'on',
      remindBeforeMin: Number(fd.get('remindBeforeMin')) || 0
    }), 'تم حفظ بند الجدول');
  },

  'notify-time': (form, fd) => {
    const t = parseHM(fd.get('time'));
    if (t == null) {
      toast('وقت غير صالح', 'err');
      return;
    }
    handleResult(store.setNotifyTime(t), 'تم تحديث وقت التذكير');
  }
});

Object.assign(ACTIONS, {
  'schedule-new': (id, value) => sheetSchedule(null, Number(value) || 0),
  'schedule-edit': id => {
    const s = state.schedule.find(x => x.id === id);
    if (s) sheetSchedule(s);
  },
  'schedule-delete': async id => {
    const s = state.schedule.find(x => x.id === id);
    if (!s) return;
    const okDelete = await confirmSheet({
      title: 'حذف بند الجدول',
      message: `سيتم حذف «${s.title}» (${DAYS_AR[s.dayIndex]} • ${s.period}).`,
      confirmText: 'حذف',
      danger: true
    });
    if (okDelete) report(store.deleteScheduleItem(id));
  },

  'task-period': (id, value) => {
    view.taskPeriod = value;
    render();
  },
  'finance-kind': (id, value) => {
    view.financeKind = value;
    render();
  },
  'toggle-numerals': () => store.setNumeralStyle(state.settings.numeralStyle === 'arabic' ? 'latin' : 'arabic'),
  'settings-numerals': (id, value) => store.setNumeralStyle(value),
  'settings-hijri': () => store.setHijriEnabled(!state.settings.hijriEnabled),
  'settings-notify-time': () => sheetNotifyTime(),

  'notifications-enable': async () => {
    if (!notificationsSupported()) {
      toast('الإشعارات غير مدعومة في هذا المتصفح', 'err');
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm !== 'granted') {
      toast(perm === 'denied' ? 'رُفض الإذن — اسمح به من إعدادات المتصفح' : 'لم يُمنح الإذن', 'err');
      render();
      return;
    }
    store.setNotifications(true);
    toast('تم تفعيل التذكير اليومي', 'ok');
    await syncReminderSnapshot(state);
    await registerPeriodicSync();
  },
  'notifications-disable': () => {
    store.setNotifications(false);
    unregisterPeriodicSync();
    toast('تم إيقاف التذكير', 'ok');
  },
  'notifications-test': async () => {
    const sent = await showAppNotification('مذكرتي 2027', 'هذا إشعار تجريبي — التذكيرات تعمل.', 'test');
    toast(sent ? 'أُرسل الإشعار التجريبي' : 'تعذر إرسال الإشعار', sent ? 'ok' : 'err');
  }
});

Object.assign(FORMS, {
  debt(form, fd) {
    handleResult(store.saveDebt({
      id: Number(form.dataset.id) || 0,
      direction: fd.get('direction'),
      personName: fd.get('personName'),
      debtType: fd.get('debtType'),
      originalAmount: String(fd.get('originalAmount') || ''),
      dateRegistered: fd.get('dateRegistered'),
      dueDate: fd.get('dueDate') || null,
      paymentMethod: fd.get('paymentMethod'),
      notes: fd.get('notes')
    }), 'تم حفظ الدين');
  },

  payment(form, fd) {
    handleResult(store.addDebtPayment(Number(form.dataset.id), {
      amount: String(fd.get('amount') || ''),
      date: fd.get('date'),
      note: fd.get('note'),
      createLinkedTx: fd.get('createLinkedTx') === 'on',
      paymentMethod: fd.get('paymentMethod')
    }), 'تم تسجيل الدفعة');
  },

  product(form, fd) {
    handleResult(store.saveProduct({
      id: Number(form.dataset.id) || 0,
      name: fd.get('name'),
      category: fd.get('category'),
      sku: fd.get('sku'),
      barcode: fd.get('barcode'),
      costPrice: String(fd.get('costPrice') || ''),
      salePrice: String(fd.get('salePrice') || ''),
      stockQty: fd.get('stockQty'),
      minStock: fd.get('minStock'),
      notes: fd.get('notes'),
      isActive: fd.get('isActive') === 'on'
    }), 'تم حفظ المنتج');
  },

  operation(form, fd) {
    handleResult(store.saveShopOperation({
      id: Number(form.dataset.id) || 0,
      type: fd.get('type'),
      date: fd.get('date'),
      itemName: fd.get('itemName'),
      productId: fd.get('productId') || null,
      quantity: fd.get('quantity'),
      unitPrice: String(fd.get('unitPrice') || ''),
      unitCost: String(fd.get('unitCost') || ''),
      additionalCost: String(fd.get('additionalCost') || ''),
      partsNote: fd.get('partsNote'),
      customerName: fd.get('customerName'),
      paymentMethod: fd.get('paymentMethod'),
      note: fd.get('note')
    }), 'تم حفظ العملية');
  },

  habit(form, fd) {
    handleResult(store.saveHabit({
      id: Number(form.dataset.id) || 0,
      title: fd.get('title'),
      description: fd.get('description'),
      isFixed: fd.get('isFixed') === 'on',
      isActive: fd.has('isActive') ? fd.get('isActive') === '1' : undefined
    }), 'تم حفظ العادة');
  },

  emergency(form, fd) {
    handleResult(store.saveEmergency({
      id: Number(form.dataset.id) || 0,
      title: fd.get('title'),
      type: fd.get('type'),
      urgency: fd.get('urgency'),
      dueDate: fd.get('dueDate'),
      dueTime: fd.get('dueTime') || null,
      expectedDurationMin: fd.get('expectedDurationMin'),
      description: fd.get('description'),
      status: fd.get('status') || undefined
    }), 'تم حفظ العمل الطارئ');
  },

  'emergency-complete': (form, fd) => {
    handleResult(store.completeEmergency(Number(form.dataset.id), {
      outcome: fd.get('outcome'),
      actualDurationMin: fd.get('actualDurationMin') || null
    }), 'تم إنجاز العمل الطارئ');
  },

  reschedule(form, fd) {
    handleResult(store.rescheduleEmergency(Number(form.dataset.id), fd.get('newDate'), fd.get('newTime') || null, fd.get('reason')), 'تمت إعادة الجدولة');
  }
});

Object.assign(ACTIONS, {
  'debt-new': () => sheetDebt(null),
  'debt-edit': id => {
    const d = state.debts.find(x => x.id === id);
    if (d) sheetDebt(d);
  },
  'debt-payment': id => {
    const d = state.debts.find(x => x.id === id);
    if (d) sheetPayment(d);
  },
  'debt-delete': async id => {
    const d = state.debts.find(x => x.id === id);
    if (!d) return;
    const okDelete = await confirmSheet({
      title: 'حذف الدين',
      message: `سيتم حذف دين «${d.personName}» بمبلغ ${Money.format(d.originalAmount)}. لا يمكن حذف دين له دفعات مسجلة.`,
      confirmText: 'حذف',
      danger: true
    });
    if (okDelete) report(store.deleteDebt(id));
  },
  'debt-filter': (id, value) => {
    view.debtFilter = value;
    render();
  },

  'shop-tab': (id, value) => {
    view.shopTab = value;
    render();
  },
  'op-new': () => sheetOperation(null),
  'op-new-product': id => sheetOperation(null, id),
  'op-edit': id => {
    const op = state.shopOperations.find(x => x.id === id);
    if (op) sheetOperation(op);
  },
  'op-delete': async id => {
    const op = state.shopOperations.find(x => x.id === id);
    if (!op) return;
    const okDelete = await confirmSheet({
      title: 'حذف العملية',
      message: `سيتم حذف عملية «${op.itemName}» (${op.type}) وإرجاع الكمية إلى المخزون إن كانت مرتبطة بمنتج.`,
      confirmText: 'حذف',
      danger: true
    });
    if (okDelete) report(store.deleteShopOperation(id));
  },
  'product-new': () => sheetProduct(null),
  'product-edit': id => {
    const p = state.products.find(x => x.id === id);
    if (p) sheetProduct(p);
  },
  'product-archive': id => {
    const p = state.products.find(x => x.id === id);
    if (p) report(store.setProductActive(id, !p.isActive), p.isActive ? 'تمت أرشفة المنتج' : 'تمت إعادة تفعيل المنتج');
  },
  'barcode-scan': () => sheetBarcodeScanner(),
  'barcode-lookup': () => {
    const el = document.getElementById('scan-manual');
    barcodeFound(el ? el.value : '');
  },
  'product-new-barcode': (id, value) => sheetProduct(null, { barcode: String(value || '') }),
  'barcode-stop': () => {
    stopBarcodeCamera();
    const st = document.getElementById('scan-status');
    if (st) { st.textContent = 'أُوقفت الكاميرا.'; st.className = 'form-note'; }
  },
  'barcode-camera': async () => {
    const video = document.getElementById('scan-video');
    const wrap = document.getElementById('scan-video-wrap');
    const status = document.getElementById('scan-status');
    const setStatus = (msg, kind = '') => {
      if (status) { status.textContent = msg; status.className = `form-note ${kind}`; }
    };
    stopBarcodeCamera();
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
      setStatus('قراءة الباركود بالكاميرا غير مدعومة في هذا المتصفح — اكتب الرمز يدويًا في الحقل أعلاه.', 'warn');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('الكاميرا غير متاحة — يلزم فتح التطبيق عبر HTTPS أو localhost.', 'warn');
      return;
    }
    if (!video || !wrap) return;
    try {
      const Detector = window.BarcodeDetector;
      let formats;
      try {
        const supported = await Detector.getSupportedFormats();
        formats = supported.filter(f => ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code', 'itf'].includes(f));
        if (!formats.length) formats = undefined;
      } catch (e) {
        formats = undefined;
      }
      const detector = formats ? new Detector({ formats }) : new Detector();
      scannerStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      video.srcObject = scannerStream;
      wrap.hidden = false;
      await video.play().catch(() => {});
      setStatus('وجّه الكاميرا نحو الباركود...');
      let busy = false;
      scannerTimer = setInterval(async () => {
        if (busy || !video.videoWidth) return;
        busy = true;
        try {
          const codes = await detector.detect(video);
          const raw = codes && codes[0] && codes[0].rawValue != null ? String(codes[0].rawValue) : '';
          if (raw) {
            stopBarcodeCamera();
            const manual = document.getElementById('scan-manual');
            if (manual) manual.value = raw;
            barcodeFound(raw);
          }
        } catch (e) { /* إطار غير صالح: نتابع */ } finally {
          busy = false;
        }
      }, 350);
    } catch (e) {
      stopBarcodeCamera();
      setStatus('تعذر تشغيل الكاميرا: ' + (e && e.name === 'NotAllowedError' ? 'رُفض إذن الكاميرا' : (e && e.message) || 'خطأ غير معروف'), 'warn');
    }
  },

  'habit-new': () => sheetHabit(null),
  'habit-edit': id => {
    const h = state.habits.find(x => x.id === id);
    if (h) sheetHabit(h);
  },
  'habit-active': id => {
    const h = state.habits.find(x => x.id === id);
    if (h) report(store.setHabitActive(id, !h.isActive));
  },
  'habit-toggle': id => store.toggleHabit(id),
  'habit-toggle-day': (id, value) => store.toggleHabit(id, Number(value)),

  'emergency-new': () => sheetEmergency(null),
  'emergency-edit': id => {
    const e = state.emergencies.find(x => x.id === id);
    if (e) sheetEmergency(e);
  },
  'emergency-delete': async id => {
    const e = state.emergencies.find(x => x.id === id);
    if (!e) return;
    const okDelete = await confirmSheet({
      title: 'حذف العمل الطارئ',
      message: `سيتم حذف «${e.title}» نهائيًا.`,
      confirmText: 'حذف',
      danger: true
    });
    if (okDelete) report(store.deleteEmergency(id));
  },
  'emergency-complete': id => {
    const e = state.emergencies.find(x => x.id === id);
    if (e) sheetCompleteEmergency(e);
  },
  'emergency-reopen': id => report(store.reopenEmergency(id)),
  'emergency-reschedule': id => {
    const e = state.emergencies.find(x => x.id === id);
    if (e) sheetReschedule(e);
  },
  'resched-option': (id, value) => {
    const o = C.emergencyRescheduleOptions(TODAY, Dates.nowMinutes(), state.settings.safetyValve);
    const choice = value === 'thu' ? o.thu : value === 'fri' ? o.fri : o.flex;
    const form = document.getElementById('resched-form');
    if (!form) return;
    form.elements.newDate.value = isoDate(choice.day);
    form.elements.newTime.value = hmString(choice.time);
    toast(choice.label);
  }
});

Object.assign(CHANGES, {
  'op-product': el => {
    const form = el.closest('form');
    const p = state.products.find(x => x.id === Number(el.value));
    if (p) {
      form.elements.itemName.value = p.name;
      form.elements.unitPrice.value = (p.salePrice / 100).toFixed(2);
      form.elements.unitCost.value = (p.costPrice / 100).toFixed(2);
      form.elements.unitCost.disabled = true;
    } else {
      form.elements.unitCost.disabled = false;
    }
    updateOpPreview(form);
  }
});

// =====================================================================
// الملاحظات
// =====================================================================
function noteLinkBox(linkType, value = '') {
  if (linkType === 'يوم') {
    const day = typeof value === 'number' ? value : parseISODate(value);
    return dateField('linkedDay', day ?? TODAY, 'اليوم المرتبط');
  }
  if (linkType === 'مهمة') {
    return selectField('linkedId', 'المهمة المرتبطة', '<option value="">اختر مهمة</option>'
      + state.tasks.map(t => `<option value="${t.id}" ${Number(value) === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join(''));
  }
  if (linkType === 'دين') {
    return selectField('linkedId', 'الدين المرتبط', '<option value="">اختر دينًا</option>'
      + state.debts.map(d => `<option value="${d.id}" ${Number(value) === d.id ? 'selected' : ''}>${esc(d.personName)} — ${Money.format(d.originalAmount)}</option>`).join(''));
  }
  if (linkType === 'مصروف') {
    return selectField('linkedId', 'المعاملة المرتبطة', '<option value="">اختر معاملة</option>'
      + state.transactions.map(t => `<option value="${t.id}" ${Number(value) === t.id ? 'selected' : ''}>${esc(t.kind)}: ${esc(t.category)} — ${Money.format(t.amount)}</option>`).join(''));
  }
  return '<div class="form-note">بدون ارتباط.</div>';
}

function sheetNote(note = null) {
  const n = note || {};
  const linkType = n.linkedType || 'لا شيء';
  openSheet({
    title: note ? 'تعديل الملاحظة' : 'ملاحظة جديدة',
    body: `<form data-form="note" data-id="${n.id || ''}">
      ${textField('title', n.title, 'العنوان (اختياري)')}
      ${areaField('content', n.content, 'نص الملاحظة', 4)}
      <div class="row-2">
        ${selectField('category', 'التصنيف', opts(NOTE_CATEGORIES, n.category || NOTE_CATEGORIES[0]))}
        ${dateField('date', n.date ?? TODAY, 'التاريخ')}
      </div>
      <div class="field">
        <label>الارتباط</label>
        <select class="input" name="linkType" data-change="note-link">
          ${NOTE_LINK_TYPES.map(v => `<option value="${attr(v)}" ${v === linkType ? 'selected' : ''}>${esc(v)}</option>`).join('')}
        </select>
      </div>
      <div id="note-link-box">${noteLinkBox(linkType, n.linkedType === 'يوم' ? n.linkedId : n.linkedId)}</div>
      ${formButtons(note ? 'حفظ' : 'إضافة الملاحظة')}
    </form>`
  });
}

// =====================================================================
// الأهداف والمراجعات والملاحظات الشهرية
// =====================================================================
function sheetGoal(goal = null) {
  const g = goal || {};
  const quarter = g.quarter ?? 0;
  openSheet({
    title: goal ? 'تعديل الهدف' : 'هدف جديد',
    body: `<form data-form="goal" data-id="${g.id || ''}">
      ${textField('title', g.title, 'عنوان الهدف', { required: true })}
      <div class="row-2">
        ${selectField('field', 'المجال', opts(GOAL_FIELDS, g.field || GOAL_FIELDS[0]))}
        ${selectField('priority', 'الأولوية', opts([1, 2, 3].map(p => ({ value: p, label: PRIORITIES[p - 1] })), g.priority || 2))}
      </div>
      <div class="row-2">
        <div class="field"><label>الفترة</label>
          <select class="input" name="quarter" data-change="goal-quarter">
            ${[[0, 'سنوي'], [1, 'الربع الأول'], [2, 'الربع الثاني'], [3, 'الربع الثالث'], [4, 'الربع الرابع']].map(([v, l]) => `<option value="${v}" ${Number(quarter) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
        </div>
        <div id="goal-month-box" ${quarter === 0 ? 'style="display:none"' : ''}>
          ${selectField('month', 'الشهر', opts(MONTHS.map((m, i) => ({ value: i + 1, label: m })), g.month || fromEpochDay(TODAY).m))}
        </div>
      </div>
      <div class="row-2">
        ${numberField('progress', g.progress ?? 0, 'التقدم %', { min: 0, max: 100 })}
        ${selectField('status', 'الحالة', opts(GOAL_STATUSES, g.status || 'لم يبدأ'))}
      </div>
      ${areaField('notes', g.notes, 'ملاحظات', 2)}
      ${formButtons(goal ? 'حفظ' : 'إضافة الهدف')}
    </form>`
  });
}

function sheetGoalProgress(g) {
  openSheet({
    title: 'تحديث تقدم الهدف',
    body: `<form data-form="goal-progress" data-id="${g.id}">
      <div class="form-note">${esc(g.title)}</div>
      ${numberField('progress', g.progress, 'نسبة التقدم %', { min: 0, max: 100, required: true })}
      ${selectField('status', 'الحالة', opts(GOAL_STATUSES, g.status))}
      ${areaField('notes', g.notes, 'ملاحظات', 2)}
      ${formButtons('حفظ')}
    </form>`
  });
}

function sheetReview(day) {
  const r = state.reviews.find(x => x.date === day) || {};
  openSheet({
    title: `مراجعة يوم ${Dates.formatShort(day)}`,
    body: `<form data-form="review" data-id="${day}">
      <label class="check"><input type="checkbox" name="hadEmergencies" ${r.hadEmergencies ? 'checked' : ''}> حصلت أعمال مستجدة اليوم</label>
      ${areaField('impactNote', r.impactNote, 'تأثير ذلك (اختياري)', 2)}
      ${areaField('win', r.win, 'أفضل إنجاز اليوم', 2)}
      ${areaField('lesson', r.lesson, 'درس اليوم', 2)}
      ${areaField('tomorrowFocus', r.tomorrowFocus, 'تركيز الغد', 2)}
      ${formButtons('حفظ المراجعة')}
    </form>`
  });
}

function sheetMonthNote(year, month) {
  const n = state.monthNotes.find(x => x.year === year && x.month === month) || {};
  openSheet({
    title: `ملاحظات ${MONTHS[month - 1]} ${year}`,
    body: `<form data-form="month-note" data-value="${year}-${month}">
      ${areaField('notes', n.notes, 'ملاحظات الشهر', 4)}
      ${areaField('challenges', n.challenges, 'التحديات', 3)}
      ${formButtons('حفظ')}
    </form>`
  });
}

// =====================================================================
// الإعدادات والنوافذ المساعدة
// =====================================================================
function sheetValve() {
  openSheet({
    title: 'صمام الأمان الأسبوعي',
    body: `<p class="small muted" style="margin-bottom:10px">عندما تطرأ أعمال مستجدة تُنقل المهام إلى هذا الموعد بقرارك وسبب مكتوب.</p>
      ${SAFETY_VALVE_OPTIONS.map(o => `<button type="button" class="btn ${state.settings.safetyValve === o ? '' : 'ghost'} block" style="margin-bottom:8px" data-action="set-valve" data-value="${attr(o)}">${esc(o)}</button>`).join('')}`
  });
}

function sheetReviewTime() {
  openSheet({
    title: 'وقت المراجعة اليومية',
    body: `<form data-form="review-time">
      ${timeField('time', state.settings.reviewTimeMin, 'الوقت')}
      ${formButtons('حفظ')}
    </form>`
  });
}

function sheetDebtDays() {
  openSheet({
    title: 'التنبيه قبل استحقاق الدين',
    body: `<form data-form="debt-days">
      ${numberField('days', state.settings.debtAlertDays, 'عدد الأيام', { min: 0, max: 60, required: true })}
      ${formButtons('حفظ')}
    </form>`
  });
}

function sheetQuick() {
  const items = [
    ['مهمة', 'tasks', 'task-new'],
    ['دخل/مصروف', 'money', 'tx-new'],
    ['دين', 'debt', 'debt-new'],
    ['عملية محل', 'shop', 'op-new'],
    ['طارئ', 'alarm', 'emergency-new'],
    ['ملاحظة', 'notes', 'note-new'],
    ['عادة', 'heart', 'habit-new'],
    ['هدف', 'target', 'goal-new']
  ];
  openSheet({
    title: 'إضافة سريعة',
    body: `<div class="quick-grid">
      ${items.map(([label, ic, action]) => `<button type="button" class="tile" data-action="${action}">${icon(ic)}<span>${esc(label)}</span></button>`).join('')}
    </div>`
  });
}

function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

Object.assign(FORMS, {
  note(form, fd) {
    const linkType = fd.get('linkType') || 'لا شيء';
    const linkedId = linkType === 'يوم' ? (fd.get('linkedDay') || '') : (fd.get('linkedId') || '');
    handleResult(store.saveNote({
      id: Number(form.dataset.id) || 0,
      title: fd.get('title'),
      content: fd.get('content'),
      category: fd.get('category'),
      linkType,
      linkedId,
      date: fd.get('date')
    }), 'تم حفظ الملاحظة');
  },

  goal(form, fd) {
    handleResult(store.saveGoal({
      id: Number(form.dataset.id) || 0,
      title: fd.get('title'),
      field: fd.get('field'),
      quarter: Number(fd.get('quarter')),
      month: Number(fd.get('month')) || null,
      priority: Number(fd.get('priority')),
      progress: Number(fd.get('progress')),
      status: fd.get('status'),
      notes: fd.get('notes'),
      year: state.settings.year
    }), 'تم حفظ الهدف');
  },

  'goal-progress': (form, fd) => {
    const g = state.goals.find(x => x.id === Number(form.dataset.id));
    if (!g) return;
    handleResult(store.saveGoal({ ...g, progress: Number(fd.get('progress')), status: fd.get('status'), notes: fd.get('notes') }), 'تم تحديث التقدم');
  },

  review(form, fd) {
    handleResult(store.saveReview({
      hadEmergencies: fd.get('hadEmergencies') === 'on',
      impactNote: fd.get('impactNote'),
      win: fd.get('win'),
      lesson: fd.get('lesson'),
      tomorrowFocus: fd.get('tomorrowFocus')
    }, Number(form.dataset.id)), 'تم حفظ المراجعة');
  },

  'month-note': (form, fd) => {
    const [y, m] = String(form.dataset.value).split('-').map(Number);
    handleResult(store.saveMonthNote(y, m, fd.get('notes'), fd.get('challenges')), 'تم حفظ ملاحظات الشهر');
  },

  'review-time': (form, fd) => {
    const t = parseHM(fd.get('time'));
    if (t == null) {
      toast('وقت غير صالح', 'err');
      return;
    }
    handleResult(store.setReviewTime(t), 'تم تحديث وقت المراجعة');
  },

  'debt-days': (form, fd) => {
    handleResult(store.setDebtAlertDays(fd.get('days')), 'تم تحديث أيام التنبيه');
  }
});

Object.assign(ACTIONS, {
  go: (id, value) => { location.hash = `#/${value}`; },
  install: () => doInstall(),
  'quick-new': () => sheetQuick(),

  'cal-day': id => {
    view.calDay = id;
    const p = fromEpochDay(id);
    view.calYm = `${p.y}-${String(p.m).padStart(2, '0')}`;
    render();
  },
  'cal-nav': (id, value) => {
    const p = fromEpochDay(view.calDay ?? TODAY);
    const ym = view.calYm || `${p.y}-${String(p.m).padStart(2, '0')}`;
    const next = C.shiftYm(ym, value === '1' ? 1 : -1);
    const np = C.parseYm(next);
    view.calYm = next;
    view.calDay = toEpochDay(np.year, np.month, 1);
    render();
  },
  'cal-today': () => {
    view.calYm = null;
    view.calDay = null;
    render();
  },
  'review-today': () => sheetReview(TODAY),
  'review-edit': id => sheetReview(id || TODAY),

  'note-new': () => sheetNote(null),
  'note-edit': id => {
    const n = state.notes.find(x => x.id === id);
    if (n) sheetNote(n);
  },
  'note-delete': async id => {
    const n = state.notes.find(x => x.id === id);
    if (!n) return;
    const okDelete = await confirmSheet({ title: 'حذف الملاحظة', message: `سيتم حذف «${n.title || n.content.slice(0, 40)}».`, confirmText: 'حذف', danger: true });
    if (okDelete) report(store.deleteNote(id));
  },
  'note-filter': (id, value) => {
    view.noteFilter = value;
    render();
  },

  'plan-tab': (id, value) => {
    view.planTab = value;
    render();
  },
  'plan-quarter': (id, value) => {
    view.planQuarter = value;
    render();
  },
  'goal-new': () => sheetGoal(null),
  'goal-edit': id => {
    const g = state.goals.find(x => x.id === id);
    if (g) sheetGoal(g);
  },
  'goal-progress': id => {
    const g = state.goals.find(x => x.id === id);
    if (g) sheetGoalProgress(g);
  },
  'goal-delete': async id => {
    const g = state.goals.find(x => x.id === id);
    if (!g) return;
    const okDelete = await confirmSheet({ title: 'حذف الهدف', message: `سيتم حذف «${g.title}» وفصل المهام المرتبطة به (دون حذفها).`, confirmText: 'حذف', danger: true });
    if (okDelete) report(store.deleteGoal(id));
  },

  'report-tab': (id, value) => {
    view.reportTab = value;
    render();
  },
  'report-nav': (id, value) => {
    const dir = value === '1' ? 1 : -1;
    let anchor = view.reportAnchor ?? TODAY;
    if (view.reportTab === 'day') anchor += dir;
    else if (view.reportTab === 'week') anchor += 7 * dir;
    else {
      const p = fromEpochDay(anchor);
      anchor = view.reportTab === 'year' ? toEpochDay(p.y + dir, p.m, 1) : toEpochDay(p.y, p.m + dir, 1);
    }
    view.reportAnchor = anchor;
    render();
  },
  'report-today': () => {
    view.reportAnchor = null;
    render();
  },
  'report-print': () => printCurrentView(),
  'month-note-edit': (id, value) => {
    const [y, m] = String(value).split('-').map(Number);
    if (y && m) sheetMonthNote(y, m);
  },

  'settings-theme': (id, value) => store.setTheme(value),
  'settings-valve': () => sheetValve(),
  'settings-review-time': () => sheetReviewTime(),
  'settings-debt-days': () => sheetDebtDays(),
  'set-valve': (id, value) => {
    if (report(store.setSafetyValve(value), `صمام الأمان: ${value}`)) closeSheet();
  },

  'backup-export': () => {
    downloadFile(`mazkirati2027-backup-${isoDate(TODAY)}.json`, store.exportJson(), 'application/json');
    toast('تم تصدير النسخة الاحتياطية', 'ok');
  },
  'backup-csv': () => {
    downloadFile(`mazkirati2027-transactions-${isoDate(TODAY)}.csv`, store.exportTransactionsCsv(), 'text/csv;charset=utf-8');
    toast('تم تصدير المعاملات', 'ok');
  },
  'backup-enc-export': () => sheetExportEncrypted(),
  'settings-auto-backup': () => report(store.setNotifyOptions({ autoBackupEnabled: !(state.settings.autoBackupEnabled !== false) }), 'تم تحديث النسخ التلقائي'),
  'settings-notify-opt': (id, value) => {
    const key = String(value || '');
    if (!['notifyTaskItems', 'notifyScheduleItems', 'notifyLowStock'].includes(key)) return;
    report(store.setNotifyOptions({ [key]: state.settings[key] === false }), 'تم تحديث خيار التذكير');
  },
  'auto-backup-restore': async (id, value) => {
    const day = String(value || '');
    const text = readAutoBackup(localStorage, day);
    if (!text) { toast('النسخة التلقائية غير متاحة', 'err'); return; }
    const okRestore = await confirmSheet({
      title: 'استعادة نسخة تلقائية',
      message: `سيتم استبدال البيانات الحالية بنسخة يوم ${day}.`,
      confirmText: 'استعادة',
      danger: true
    });
    if (okRestore) report(store.importJson(text), 'استُعيدت النسخة التلقائية');
  },
  'print-view': () => printCurrentView(),

  'pin-set': () => sheetPinForm('set'),
  'pin-change': () => sheetPinForm('change'),
  'pin-disable': () => sheetPinForm('disable'),
  'lock-now': () => {
    closeSheet();
    clearSessionUnlocked();
    showLockScreen();
  },

  'sync-config': () => sheetSyncConfig(),
  'sync-push': async () => {
    const cfg = readSyncCfg();
    const v = validSyncConfig(cfg);
    if (!v.ok) { toast(v.error, 'err'); return; }
    try {
      toast('جارٍ الرفع المشفّر...');
      const res = await pushToCloud(store.exportJson(), cfg);
      markSynced();
      render();
      toast(`تم رفع النسخة المشفّرة (${res.updatedAt})`, 'ok');
    } catch (e) {
      toast(e.message || 'فشل الرفع', 'err');
    }
  },
  'sync-pull': async () => {
    const cfg = readSyncCfg();
    const v = validSyncConfig(cfg);
    if (!v.ok) { toast(v.error, 'err'); return; }
    const okPull = await confirmSheet({
      title: 'الجلب من السحابة',
      message: 'سيتم استبدال البيانات المحلية بالنسخة السحابية بعد فك تشفيرها. هل أنت متأكد؟',
      confirmText: 'جلب واستبدال',
      danger: true
    });
    if (!okPull) return;
    try {
      toast('جارٍ الجلب وفك التشفير...');
      const res = await pullFromCloud(cfg);
      if (!res) { toast('لا توجد نسخة سحابية لهذا الرمز بعد', 'err'); return; }
      const r = store.importJson(res.text);
      if (r.ok) {
        markSynced();
        toast('تم جلب النسخة السحابية واستيرادها', 'ok');
      } else {
        toast(r.error || 'النسخة السحابية غير صالحة', 'err');
      }
    } catch (e) {
      toast(e.message || 'فشل الجلب', 'err');
    }
  },
  'backup-import': () => document.getElementById('import-file')?.click(),
  'backup-reset': async () => {
    const okReset = await confirmSheet({
      title: 'إعادة تعيين البيانات',
      message: 'ستُمسح كل التعديلات والمعاملات والديون والملاحظات في هذا المتصفح وتُعاد الخطة الأصلية 2027. صدّر نسخة احتياطية أولًا إن أردت الرجوع.',
      confirmText: 'مسح وإعادة التعيين',
      danger: true
    });
    if (okReset) report(store.resetToSeed(), 'أُعيدت الخطة الأصلية');
  }
});

Object.assign(FORMS, {
  'pin-set': async (form, fd) => {
    try {
      if (pinEnabled()) {
        const okCur = await verifyPinRecord(readPinRecord(), String(fd.get('currentPin') || '').trim());
        if (!okCur) { toast('رمز PIN الحالي غير صحيح', 'err'); return; }
      }
      const pin = String(fd.get('newPin') || '').trim();
      const confirmPin = String(fd.get('confirmPin') || '').trim();
      if (!validPinFormat(pin)) { toast('رمز PIN يجب أن يكون من 4 إلى 8 أرقام', 'err'); return; }
      if (pin !== confirmPin) { toast('الرمزان غير متطابقين', 'err'); return; }
      writePinRecord(await createPinRecord(pin));
      markSessionUnlocked();
      closeSheet();
      render();
      toast('تم حفظ رمز PIN', 'ok');
    } catch (e) {
      toast(e.message || 'تعذر حفظ الرمز', 'err');
    }
  },
  'pin-disable': async (form, fd) => {
    try {
      const okCur = await verifyPinRecord(readPinRecord(), String(fd.get('currentPin') || '').trim());
      if (!okCur) { toast('رمز PIN الحالي غير صحيح', 'err'); return; }
      writePinRecord(null);
      clearSessionUnlocked();
      closeSheet();
      render();
      toast('أُلغي قفل PIN', 'ok');
    } catch (e) {
      toast(e.message || 'تعذر إلغاء القفل', 'err');
    }
  },
  'backup-enc': async (form, fd) => {
    const pass = String(fd.get('pass') || '');
    const pass2 = String(fd.get('pass2') || '');
    if (pass.length < 6) { toast('عبارة المرور يجب أن تكون 6 أحرف على الأقل', 'err'); return; }
    if (pass !== pass2) { toast('عبارتا المرور غير متطابقتين', 'err'); return; }
    try {
      const text = await encryptBackup(store.exportJson(), pass);
      downloadFile(`mazkirati2027-backup-${isoDate(TODAY)}.mzk.json`, text, 'application/json');
      closeSheet();
      toast('تم تصدير النسخة المشفّرة', 'ok');
    } catch (e) {
      toast(e.message || 'تعذر تشفير النسخة', 'err');
    }
  },
  'backup-dec': async (form, fd) => {
    const env = pendingEncryptedBackup;
    if (!env) { toast('لم يُحدَّد ملف مشفّر', 'err'); return; }
    try {
      const text = await decryptBackup(env, String(fd.get('pass') || ''));
      const res = store.importJson(text);
      if (res.ok === false) { toast(res.error || 'النسخة غير صالحة', 'err'); return; }
      pendingEncryptedBackup = null;
      closeSheet();
      render();
      toast('تم استيراد النسخة المشفّرة', 'ok');
    } catch (e) {
      toast(e.message || 'تعذر فك التشفير', 'err');
    }
  },
  'sync-config': (form, fd) => {
    const raw = { url: fd.get('url'), id: fd.get('id'), pass: fd.get('pass'), autoPush: fd.get('autoPush') === 'on' };
    const v = validSyncConfig(raw);
    if (!v.ok) { toast(v.error, 'err'); return; }
    saveSyncCfg({ ...normalizeSyncConfig(raw), autoPush: raw.autoPush });
    closeSheet();
    render();
    toast('تم حفظ إعدادات المزامنة', 'ok');
  }
});

Object.assign(CHANGES, {
  'note-link': el => {
    const box = el.closest('form').querySelector('#note-link-box');
    if (box) box.innerHTML = noteLinkBox(el.value);
  },
  'goal-quarter': el => {
    const box = el.closest('form').querySelector('#goal-month-box');
    if (box) box.style.display = Number(el.value) > 0 ? '' : 'none';
  },
  'import-file': async el => {
    const file = el.files && el.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
      if (isEncryptedEnvelope(parsed)) {
        pendingEncryptedBackup = parsed;
        sheetDecryptBackup();
      } else {
        report(store.importJson(text), 'تم استيراد النسخة الاحتياطية');
      }
    } catch (err) {
      toast('تعذر قراءة الملف', 'err');
    } finally {
      el.value = '';
    }
  }
});

// ------------------------------ الإقلاع ------------------------------
init();
