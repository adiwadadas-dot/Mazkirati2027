// store.js — الحالة + التخزين المحلي (localStorage) + كل عمليات التعديل مع سجل التدقيق.
// لا يتصل بأي خادم؛ البيانات لا تغادر الجهاز.
import {
  Dates, Money, clamp, nextId, parseMoneyFlexible, parseIntIn, isoDate, parseISODate, pad2, parseHM,
  GOAL_FIELDS, TASK_STATUSES, GOAL_STATUSES, PRIORITIES, TASK_PERIODS, PERIOD_TIMES, PERIODS,
  SCOPES, EMERGENCY_TYPES, URGENCIES, EMERGENCY_STATUSES, DEBT_DIRECTIONS, DEBT_TYPES,
  PRODUCT_CATEGORIES, OPERATION_TYPES, NOTE_CATEGORIES, NOTE_LINK_TYPES, SAFETY_VALVE_OPTIONS,
  PAYMENT_METHODS, EXPENSE_TYPES, fromEpochDay, toEpochDay, daysInMonth, DAYS_AR
} from './core.js';
import { createInitialState } from './seed.js';
import { operationTotals, debtStats } from './calc.js';

export const STORAGE_KEY = 'mazkirati2027.pwa.v1';
export const BACKUP_APP = 'mazkirati2027';
export const BACKUP_FORMAT = 1;

const STATE_ARRAYS = [
  'goals', 'tasks', 'postponeLogs', 'schedule', 'habits', 'habitLogs', 'categories',
  'transactions', 'debts', 'debtPayments', 'products', 'shopOperations', 'emergencies',
  'notes', 'reviews', 'monthNotes', 'audit'
];
const DEFAULT_SETTINGS = {
  themeMode: 'system', year: 2027, safetyValve: 'مساء الخميس', budgetEnabled: false,
  budgetAmountCents: 0, budgetAlertPercent: 80, reviewTimeMin: 21 * 60 + 30, debtAlertDays: 3,
  numeralStyle: 'latin', hijriEnabled: true, notificationsEnabled: false, notifyTimeMin: 20 * 60,
  notifyTaskItems: true, notifyScheduleItems: true, notifyLowStock: true, autoBackupEnabled: true
};

function isObj(v) { return v != null && typeof v === 'object' && !Array.isArray(v); }
function intOr(v, fallback) { return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback; }
function timeOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 1439 ? v : null;
  return parseHM(v);
}
function err(message) { return { ok: false, error: message }; }
function ok(extra) { return { ok: true, ...(extra || {}) }; }

/** يضمن وجود كل الحقول والمصفوفات ويعيد كائنًا صالحًا (يُستخدم عند التحميل والاستيراد) */
export function normalizeState(raw) {
  if (!isObj(raw)) throw new Error('صيغة البيانات غير صالحة');
  const base = createInitialState(0, 0);
  const out = { schema: 1, seededAt: intOr(raw.seededAt, Date.now()) };
  for (const k of STATE_ARRAYS) out[k] = Array.isArray(raw[k]) ? raw[k].filter(isObj) : [];
  const s = isObj(raw.settings) ? raw.settings : {};
  out.settings = {
    ...DEFAULT_SETTINGS,
    themeMode: ['system', 'light', 'dark'].includes(s.themeMode) ? s.themeMode : 'system',
    year: Number.isFinite(s.year) && s.year > 2000 && s.year < 2200 ? Math.trunc(s.year) : 2027,
    safetyValve: SAFETY_VALVE_OPTIONS.includes(s.safetyValve) ? s.safetyValve : 'مساء الخميس',
    budgetEnabled: !!s.budgetEnabled,
    budgetAmountCents: Math.max(0, intOr(s.budgetAmountCents, 0)),
    budgetAlertPercent: clamp(intOr(s.budgetAlertPercent, 80), 10, 100),
    reviewTimeMin: clamp(intOr(s.reviewTimeMin, 21 * 60 + 30), 0, 1439),
    debtAlertDays: clamp(intOr(s.debtAlertDays, 3), 0, 60),
    numeralStyle: s.numeralStyle === 'arabic' ? 'arabic' : 'latin',
    hijriEnabled: s.hijriEnabled !== false,
    notificationsEnabled: !!s.notificationsEnabled,
    notifyTimeMin: clamp(intOr(s.notifyTimeMin, 20 * 60), 0, 1439),
    notifyTaskItems: s.notifyTaskItems !== false,
    notifyScheduleItems: s.notifyScheduleItems !== false,
    notifyLowStock: s.notifyLowStock !== false,
    autoBackupEnabled: s.autoBackupEnabled !== false
  };
  void base;
  return out;
}

export function createStore(options = {}) {
  const storage = options.storage !== undefined ? options.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  const key = options.key || STORAGE_KEY;
  const now = options.now || (() => Date.now());
  let state = load();
  const listeners = new Set();

  function load() {
    try {
      const raw = storage && storage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        const st = normalizeState(parsed && parsed.data ? parsed.data : parsed);
        // لو كانت البيانات فارغة تمامًا (بلا أهداف) نعيد التهيئة
        if (st.goals.length > 0) return st;
      }
    } catch (e) {
      console.warn('تعذر قراءة البيانات المحفوظة، سيتم البدء بالخطة الأصلية.', e);
    }
    return freshState();
  }

  function freshState() {
    const fresh = createInitialState(now(), Dates.todayEpoch());
    fresh.settings = { ...DEFAULT_SETTINGS, ...(fresh.settings || {}) };
    return fresh;
  }

  function save() {
    try {
      if (storage) storage.setItem(key, JSON.stringify(state));
    } catch (e) {
      console.warn('تعذر حفظ البيانات محليًا (قد تكون مساحة التخزين ممتلئة).', e);
    }
  }

  function emit() {
    for (const fn of [...listeners]) {
      try { fn(state); } catch (e) { console.error(e); }
    }
  }

  function commit() {
    save();
    emit();
  }

  function audit(entityType, entityId, action, details) {
    state.audit.unshift({ id: nextId(state.audit), entityType, entityId: entityId || 0, action, details, createdAt: now() });
    if (state.audit.length > 800) state.audit.length = 800;
  }

  function find(list, id) {
    return state[list].find(x => x.id === Number(id));
  }

  // =====================================================================
  // المهام
  // =====================================================================
  function saveTask(input) {
    const title = String(input.title ?? '').trim();
    if (!title) return err('عنوان المهمة مطلوب');
    const dueDate = Number.isInteger(input.dueDate) ? input.dueDate : parseISODate(input.dueDate);
    if (!Number.isInteger(dueDate)) return err('تاريخ الاستحقاق غير صالح');
    const startDate = Number.isInteger(input.startDate) ? input.startDate : (parseISODate(input.startDate) ?? dueDate);
    if (!Number.isInteger(startDate)) return err('تاريخ البداية غير صالح');
    if (dueDate < startDate) return err('تاريخ الاستحقاق لا يمكن أن يسبق تاريخ البداية');
    const status = TASK_STATUSES.includes(input.status) ? input.status : 'لم يبدأ';
    const priority = [1, 2, 3].includes(Number(input.priority)) ? Number(input.priority) : 2;
    const period = TASK_PERIODS.includes(input.period) ? input.period : 'غير محدد';
    const description = String(input.description ?? '').trim();
    const notes = String(input.notes ?? '').trim();
    const isFixed = !!input.isFixed;
    const dueTime = timeOrNull(input.dueTime);
    const reminderEnabled = !!input.reminderEnabled;
    const reminderMinutes = clamp(intOr(Number(input.reminderMinutes), 15), 0, 240);
    const t = now();
    if (input.id) {
      const old = find('tasks', input.id);
      if (!old) return err('المهمة غير موجودة');
      const updated = { ...old, title, description, notes, dueDate, startDate, period, priority, status, isFixed, dueTime, reminderEnabled, reminderMinutes };
      if (status === 'مكتمل') { updated.progress = 100; updated.completedAt = old.status === 'مكتمل' ? (old.completedAt ?? t) : t; }
      else { updated.progress = 0; updated.completedAt = null; }
      const changes = [];
      if (old.title !== title) changes.push(`العنوان: «${old.title}» ← «${title}»`);
      if (old.dueDate !== dueDate) changes.push(`الاستحقاق: ${Dates.formatShort(old.dueDate)} ← ${Dates.formatShort(dueDate)}`);
      if (old.startDate !== startDate) changes.push(`البداية: ${Dates.formatShort(old.startDate)} ← ${Dates.formatShort(startDate)}`);
      if ((old.dueTime ?? null) !== dueTime) changes.push(`الوقت: ${old.dueTime != null ? Dates.formatTime(old.dueTime) : 'بدون'} ← ${dueTime != null ? Dates.formatTime(dueTime) : 'بدون'}`);
      if (!!old.reminderEnabled !== reminderEnabled) changes.push(reminderEnabled ? `تفعيل التذكير قبل ${reminderMinutes} دقيقة` : 'إيقاف تذكير المهمة');
      if (old.reminderEnabled && old.reminderMinutes !== reminderMinutes) changes.push(`مهلة التذكير: ${old.reminderMinutes} ← ${reminderMinutes} دقيقة`);
      if (old.priority !== priority) changes.push(`الأولوية: ${['', 'عالية', 'متوسطة', 'منخفضة'][old.priority]} ← ${['', 'عالية', 'متوسطة', 'منخفضة'][priority]}`);
      if (old.period !== period) changes.push(`الفترة: ${old.period} ← ${period}`);
      if (old.status !== status) changes.push(`الحالة: ${old.status} ← ${status}`);
      if (old.description !== description) changes.push('تحديث الوصف');
      if (old.notes !== notes) changes.push('تحديث الملاحظات');
      if (old.isFixed !== isFixed) changes.push(isFixed ? 'حماية المهمة ككتلة ثابتة' : 'إلغاء حماية الكتلة الثابتة');
      state.tasks = state.tasks.map(x => x.id === old.id ? updated : x);
      audit('مهمة', old.id, 'تعديل', changes.join('؛ ') || 'تحديث المهمة');
      commit();
      return ok({ id: old.id });
    }
    const maxOrder = state.tasks.reduce((m, x) => Math.max(m, x.sortOrder ?? 0), 0);
    const task = {
      id: nextId(state.tasks), title, description, goalId: null, year: 2027, quarter: 0, week: null, weekLabel: '',
      startDate, dueDate, dueTime, period, priority, status, isFixed, progress: status === 'مكتمل' ? 100 : 0, notes,
      originalStart: startDate, originalDue: dueDate, postponeCount: 0, isOriginal: false, source: 'user',
      reminderEnabled, reminderMinutes, autoSource: null,
      sortOrder: maxOrder + 1, createdAt: t, completedAt: status === 'مكتمل' ? t : null
    };
    state.tasks.push(task);
    audit('مهمة', task.id, 'إضافة', `مهمة جديدة: «${title}» — الاستحقاق ${Dates.formatShort(dueDate)}${dueTime != null ? ' ' + Dates.formatTime(dueTime) : ''} — الأولوية ${['', 'عالية', 'متوسطة', 'منخفضة'][priority]}${reminderEnabled ? ` — تذكير قبل ${reminderMinutes} دقيقة` : ''}`);
    commit();
    return ok({ id: task.id });
  }

  function toggleTask(id, todayE = Dates.todayEpoch()) {
    const old = find('tasks', id);
    if (!old) return err('المهمة غير موجودة');
    const completing = old.status !== 'مكتمل';
    const updated = completing
      ? { ...old, status: 'مكتمل', progress: 100, completedAt: now() }
      : { ...old, status: 'لم يبدأ', progress: 0, completedAt: null };
    state.tasks = state.tasks.map(x => x.id === old.id ? updated : x);
    audit('مهمة', old.id, completing ? 'إكمال' : 'إعادة فتح', completing
      ? `إكمال «${old.title}»` + (old.dueDate < todayE ? ` (كانت متأخرة عن ${Dates.formatShort(old.dueDate)})` : '')
      : `إعادة فتح «${old.title}»`);
    commit();
    return ok({ completed: completing });
  }

  function deleteTask(id) {
    const old = find('tasks', id);
    if (!old) return err('المهمة غير موجودة');
    state.tasks = state.tasks.filter(x => x.id !== old.id);
    audit('مهمة', old.id, 'حذف', `حذف مهمة: «${old.title}» (الاستحقاق ${Dates.formatShort(old.dueDate)}، الحالة ${old.status}) — سجل التأجيل المرتبط بها محفوظ`);
    commit();
    return ok();
  }

  /** تأجيل المهمة: يتطلب تاريخًا جديدًا وسببًا مكتوبًا؛ لا يوجد نقل تلقائي */
  function postponeTask(id, newDate, reason, opts = {}) {
    const old = find('tasks', id);
    if (!old) return err('المهمة غير موجودة');
    const day = Number.isInteger(newDate) ? newDate : parseISODate(newDate);
    if (!Number.isInteger(day)) return err('اختر التاريخ الجديد للتأجيل');
    if (day === old.dueDate) return err('التاريخ الجديد مطابق للتاريخ الحالي');
    const why = String(reason ?? '').trim();
    if (!why) return err('سبب التأجيل مطلوب — لا تُنقل أي مهمة دون سبب مكتوب');
    if (old.status === 'مكتمل') return err('لا يمكن تأجيل مهمة مكتملة؛ أعد فتحها أولًا');
    if (old.status === 'ملغى') return err('لا يمكن تأجيل مهمة ملغاة');
    const log = {
      id: nextId(state.postponeLogs), taskId: old.id, taskTitle: old.title, oldDate: old.dueDate, newDate: day,
      oldTime: null, newTime: null, reason: why, emergencyId: null, toSafetyValve: !!opts.toSafetyValve, createdAt: now()
    };
    state.postponeLogs.push(log);
    state.tasks = state.tasks.map(x => x.id === old.id ? { ...x, dueDate: day, postponeCount: (x.postponeCount || 0) + 1 } : x);
    audit('مهمة', old.id, 'تأجيل', `«${old.title}»: ${Dates.formatShort(old.dueDate)} ← ${Dates.formatShort(day)}` + (log.toSafetyValve ? ' (صمام الأمان الأسبوعي)' : '') + ` — السبب: ${why}`);
    commit();
    return ok({ logId: log.id });
  }

  /** يربط/يزيل المهام التلقائية لجدول اليوم المحدد دون حفظ (داخلي) */
  function applyScheduleTaskSync(todayE) {
    const dayIdx = Dates.dayIndex(todayE);
    const active = state.schedule.filter(s => s.isActive && s.autoTask && s.dayIndex === dayIdx && s.startMin != null);
    const wanted = new Map(active.map(s => [`schedule:${s.id}:${todayE}`, s]));
    let changed = 0;
    // إزالة مهام اليوم التلقائية غير المطلوبة (غير المكتملة فقط؛ المكتملة تبقى سجلًا)
    const before = state.tasks.length;
    state.tasks = state.tasks.filter(t => {
      if (t.autoSource && t.autoSource.startsWith('schedule:') && t.dueDate === todayE && !wanted.has(t.autoSource) && t.status !== 'مكتمل') return false;
      return true;
    });
    changed += before - state.tasks.length;
    for (const [key, s] of wanted) {
      const existing = state.tasks.find(t => t.autoSource === key);
      if (existing) {
        const patch = {};
        if (existing.title !== s.title) patch.title = s.title;
        if ((existing.description || '') !== (s.description || '')) patch.description = s.description || '';
        if ((existing.dueTime ?? null) !== s.startMin) patch.dueTime = s.startMin;
        if ((existing.goalId ?? null) !== (s.goalId ?? null)) patch.goalId = s.goalId ?? null;
        if (!!existing.reminderEnabled !== !!s.remindEnabled) patch.reminderEnabled = !!s.remindEnabled;
        if ((existing.reminderMinutes ?? 15) !== (s.remindBeforeMin ?? 10)) patch.reminderMinutes = s.remindBeforeMin ?? 10;
        if (existing.isFixed !== !!s.isFixed) patch.isFixed = !!s.isFixed;
        if (existing.period !== s.period) patch.period = s.period;
        if (existing.status !== 'مكتمل' && existing.status !== 'ملغى') {
          if (existing.dueDate !== todayE) patch.dueDate = todayE;
          if (existing.startDate !== todayE) patch.startDate = todayE;
        }
        if (Object.keys(patch).length) { Object.assign(existing, patch); changed++; }
      } else {
        const maxOrder = state.tasks.reduce((m, x) => Math.max(m, x.sortOrder ?? 0), 0);
        const t = now();
        state.tasks.push({
          id: nextId(state.tasks), title: s.title, description: s.description || '', goalId: s.goalId ?? null,
          year: state.settings.year || 2027, quarter: 0, week: null, weekLabel: '',
          startDate: todayE, dueDate: todayE, dueTime: s.startMin, period: s.period, priority: 2, status: 'لم يبدأ',
          isFixed: !!s.isFixed, progress: 0, notes: '', originalStart: todayE, originalDue: todayE, postponeCount: 0,
          isOriginal: false, source: 'schedule', autoSource: key,
          reminderEnabled: !!s.remindEnabled, reminderMinutes: s.remindBeforeMin ?? 10,
          sortOrder: maxOrder + 1, createdAt: t, completedAt: null
        });
        changed++;
      }
    }
    return changed;
  }

  /**
   * يزامن مهام اليوم التلقائية مع بنود الجدول المرتبطة بها (بند autoTask مربوط بهدف أو بدونه).
   * يُنشئ مهمة لليوم لكل بند نشط في يوم اليوم، ويحدّثها عند تغيّر البند، ويزيل غير المكتملة عند الحذف/الإيقاف.
   */
  function syncScheduleTasks(todayE = Dates.todayEpoch()) {
    const changed = applyScheduleTaskSync(Number.isInteger(todayE) ? todayE : Dates.todayEpoch());
    if (changed) {
      audit('الجدول', 0, 'مزامنة', `مزامنة الجدول مع المهام: ${changed} تغييرًا في مهام اليوم`);
      commit();
    }
    return ok({ changed });
  }

  // =====================================================================
  // الجدول الأسبوعي (البرنامج اليومي)
  // =====================================================================
  function saveScheduleItem(input) {
    const dayIndex = Number(input.dayIndex);
    if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) return err('اختر يومًا صحيحًا');
    if (!PERIODS.includes(input.period)) return err('اختر الفترة');
    const title = String(input.title ?? '').trim();
    if (!title) return err('عنوان البند مطلوب');
    const startMin = parseIntIn(input.startMin, 0, 1439);
    const endMin = parseIntIn(input.endMin, 0, 1439);
    if (startMin == null || endMin == null) return err('أدخل وقت بداية ونهاية صحيحين');
    if (endMin <= startMin) return err('وقت النهاية يجب أن يكون بعد وقت البداية');
    const description = String(input.description ?? '').trim();
    const isFixed = !!input.isFixed;
    const isActive = input.isActive === undefined ? true : !!input.isActive;
    let goalId = input.goalId == null || input.goalId === '' || Number(input.goalId) === 0 ? null : Number(input.goalId);
    if (goalId != null && !state.goals.some(g => g.id === goalId)) return err('الهدف المرتبط غير موجود');
    const autoTask = !!input.autoTask;
    const remindEnabled = !!input.remindEnabled;
    const remindBeforeMin = clamp(intOr(Number(input.remindBeforeMin), 10), 0, 240);
    const dayName = DAYS_AR[dayIndex];
    const goalTitle = id => (state.goals.find(g => g.id === id) || {}).title || '';
    if (input.id) {
      const old = find('schedule', input.id);
      if (!old) return err('البند غير موجود');
      const updated = {
        ...old, dayIndex, period: input.period, title, description, startMin, endMin, isFixed, isActive,
        goalId, autoTask, remindEnabled, remindBeforeMin, isCustom: true
      };
      const changes = [];
      if (old.dayIndex !== dayIndex) changes.push(`اليوم: ${DAYS_AR[old.dayIndex]} ← ${dayName}`);
      if (old.title !== title) changes.push(`العنوان: «${old.title}» ← «${title}»`);
      if (old.startMin !== startMin || old.endMin !== endMin) changes.push(`الوقت: ${Dates.formatTime(old.startMin)}–${Dates.formatTime(old.endMin)} ← ${Dates.formatTime(startMin)}–${Dates.formatTime(endMin)}`);
      if (old.period !== input.period) changes.push(`الفترة: ${old.period} ← ${input.period}`);
      if (old.isFixed !== isFixed) changes.push(isFixed ? 'حماية ككتلة ثابتة' : 'إلغاء الحماية');
      if (old.isActive !== isActive) changes.push(isActive ? 'تنشيط' : 'إيقاف');
      if ((old.goalId ?? null) !== goalId) changes.push(`الهدف المرتبط: ${goalTitle(old.goalId) || 'بدون'} ← ${goalTitle(goalId) || 'بدون'}`);
      if (!!old.autoTask !== autoTask) changes.push(autoTask ? 'إنشاء مهمة تلقائية' : 'إيقاف المهمة التلقائية');
      if (!!old.remindEnabled !== remindEnabled) changes.push(remindEnabled ? `تفعيل التذكير قبل ${remindBeforeMin} دقيقة` : 'إيقاف التذكير');
      state.schedule = state.schedule.map(x => x.id === old.id ? updated : x);
      const synced = applyScheduleTaskSync(Dates.todayEpoch());
      if (synced) changes.push(`تحديث ${synced} مهمة تلقائية`);
      audit('الجدول', old.id, 'تعديل', `${dayName} (${input.period}) — ${changes.join('؛ ') || 'تحديث البند'}`);
      commit();
      return ok({ id: old.id });
    }
    const maxOrder = state.schedule.reduce((m, x) => Math.max(m, x.sortOrder || 0), 0);
    const item = {
      id: nextId(state.schedule), dayIndex, period: input.period, title, description, startMin, endMin,
      repeatType: 'أسبوعي', isActive, isFixed, isCustom: true, sortOrder: maxOrder + 1, createdAt: now(),
      goalId, autoTask, remindEnabled, remindBeforeMin
    };
    state.schedule.push(item);
    const synced = applyScheduleTaskSync(Dates.todayEpoch());
    audit('الجدول', item.id, 'إضافة', `بند جديد ${dayName} (${input.period}): «${title}» ${Dates.formatTime(startMin)}–${Dates.formatTime(endMin)}`
      + (goalId ? ` — مرتبط بهدف «${goalTitle(goalId)}»` : '') + (autoTask ? ' — مع مهمة تلقائية' : '') + (synced ? ` (${synced} مهمة)` : ''));
    commit();
    return ok({ id: item.id });
  }

  function deleteScheduleItem(id) {
    const old = find('schedule', id);
    if (!old) return err('البند غير موجود');
    state.schedule = state.schedule.filter(x => x.id !== old.id);
    const synced = applyScheduleTaskSync(Dates.todayEpoch());
    audit('الجدول', old.id, 'حذف', `حذف بند ${DAYS_AR[old.dayIndex]} (${old.period}): «${old.title}»` + (synced ? ` — أُزيلت ${synced} مهمة تلقائية غير مكتملة` : ''));
    commit();
    return ok();
  }

  function setScheduleActive(id, active) {
    const old = find('schedule', id);
    if (!old) return err('البند غير موجود');
    state.schedule = state.schedule.map(x => x.id === old.id ? { ...x, isActive: !!active } : x);
    const synced = applyScheduleTaskSync(Dates.todayEpoch());
    audit('الجدول', old.id, active ? 'تنشيط' : 'إيقاف', `«${old.title}»` + (synced ? ` — تحديث ${synced} مهمة تلقائية` : ''));
    commit();
    return ok();
  }

  // =====================================================================
  // الأهداف (الخطة السنوية)
  // =====================================================================
  function goalRange(year, quarter, month) {
    if (!quarter || quarter === 0) return { start: toEpochDay(year, 1, 1), end: toEpochDay(year, 12, 31) };
    if (month) return { start: toEpochDay(year, month, 1), end: toEpochDay(year, month, daysInMonth(year, month)) };
    const firstMonth = (quarter - 1) * 3 + 1;
    return { start: toEpochDay(year, firstMonth, 1), end: toEpochDay(year, firstMonth + 2, daysInMonth(year, firstMonth + 2)) };
  }

  function saveGoal(input) {
    const title = String(input.title ?? '').trim();
    if (!title) return err('عنوان الهدف مطلوب');
    if (!GOAL_FIELDS.includes(input.field)) return err('اختر مجال الهدف');
    const quarter = clamp(intOr(Number(input.quarter), 1), 0, 4);
    const year = Number.isInteger(input.year) ? input.year : 2027;
    const month = quarter === 0 ? null : (Number.isInteger(Number(input.month)) && Number(input.month) >= 1 && Number(input.month) <= 12 ? Number(input.month) : null);
    if (quarter > 0 && month == null) return err('اختر شهر الهدف');
    const priority = [1, 2, 3].includes(Number(input.priority)) ? Number(input.priority) : 2;
    let progress = clamp(Math.trunc(Number(input.progress) || 0), 0, 100);
    let status = GOAL_STATUSES.includes(input.status) ? input.status : 'لم يبدأ';
    if (status !== 'ملغى') {
      if (progress >= 100) status = 'مكتمل';
      else if (progress > 0 && status === 'لم يبدأ') status = 'قيد التنفيذ';
      else if (progress === 0 && status === 'مكتمل') status = 'لم يبدأ';
    }
    const notes = String(input.notes ?? '').trim();
    const { start, end } = goalRange(year, quarter, month);
    if (input.id) {
      const old = find('goals', input.id);
      if (!old) return err('الهدف غير موجود');
      const updated = { ...old, title, field: input.field, quarter, month, priority, year, status, progress, notes, startDate: start, endDate: end };
      const changes = [];
      if (old.title !== title) changes.push(`العنوان: «${old.title}» ← «${title}»`);
      if (old.progress !== progress) changes.push(`التقدم: ${old.progress}% ← ${progress}%`);
      if (old.status !== status) changes.push(`الحالة: ${old.status} ← ${status}`);
      if (old.field !== input.field) changes.push(`المجال: ${old.field} ← ${input.field}`);
      if (old.priority !== priority) changes.push(`الأولوية: ${old.priority} ← ${priority}`);
      if (old.quarter !== quarter || old.month !== month) changes.push(`التوقيت: ${old.quarter === 0 ? 'سنوي' : (old.month ? Dates.MONTHS[old.month - 1] : `الربع ${old.quarter}`)} ← ${quarter === 0 ? 'سنوي' : Dates.MONTHS[month - 1]}`);
      if (old.notes !== notes) changes.push('تحديث الملاحظات');
      state.goals = state.goals.map(x => x.id === old.id ? updated : x);
      audit('هدف', old.id, 'تعديل', changes.join('؛ ') || 'تحديث الهدف');
      commit();
      return ok({ id: old.id });
    }
    const g = {
      id: nextId(state.goals), title, field: input.field, quarter, month, year, startDate: start, endDate: end,
      priority, status, progress, notes, isOriginal: false, originalLabel: '', createdAt: now()
    };
    state.goals.push(g);
    audit('هدف', g.id, 'إضافة', `هدف جديد (${quarter === 0 ? 'سنوي' : Dates.MONTHS[month - 1] + ' ' + year}): «${title}» — ${input.field}`);
    commit();
    return ok({ id: g.id });
  }

  function updateGoalProgress(id, progress) {
    const old = find('goals', id);
    if (!old) return err('الهدف غير موجود');
    return saveGoal({ ...old, progress, status: old.status });
  }

  function deleteGoal(id) {
    const old = find('goals', id);
    if (!old) return err('الهدف غير موجود');
    state.goals = state.goals.filter(x => x.id !== old.id);
    let unlinked = 0;
    state.tasks = state.tasks.map(t => { if (t.goalId === old.id) { unlinked++; return { ...t, goalId: null }; } return t; });
    let unlinkedSched = 0;
    state.schedule = state.schedule.map(s => { if (s.goalId === old.id) { unlinkedSched++; return { ...s, goalId: null }; } return s; });
    audit('هدف', old.id, 'حذف', `حذف هدف: «${old.title}» (${old.quarter === 0 ? 'سنوي' : Dates.MONTHS[(old.month || 1) - 1] + ' ' + old.year})` + (unlinked ? ` — فُصل عن ${unlinked} مهمة` : '') + (unlinkedSched ? ` و${unlinkedSched} بند جدول` : ''));
    commit();
    return ok();
  }

  // =====================================================================
  // المال: المعاملات والتصنيفات والميزانية
  // =====================================================================
  function parseAmount(v) {
    if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : null;
    return Money.parse(String(v ?? ''));
  }

  function saveTransaction(input) {
    const t = now();
    // معاملة مرتبطة بدفعة دين: يُسمح بتعديل التصنيف والملاحظة فقط (حماية من الاحتساب المزدوج)
    if (input.id) {
      const oldLinked = find('transactions', input.id);
      if (oldLinked && oldLinked.linkedPaymentId != null) {
        const categoryLinked = String(input.category ?? '').trim();
        if (!categoryLinked) return err('اختر التصنيف');
        const noteLinked = String(input.note ?? '').trim();
        const updatedLinked = { ...oldLinked, category: categoryLinked, note: noteLinked, updatedAt: t };
        const changesLinked = [];
        if (oldLinked.category !== categoryLinked) changesLinked.push(`التصنيف: ${oldLinked.category} ← ${categoryLinked}`);
        if (oldLinked.note !== noteLinked) changesLinked.push('تحديث الملاحظة');
        state.transactions = state.transactions.map(x => x.id === oldLinked.id ? updatedLinked : x);
        audit('معاملة', oldLinked.id, 'تعديل', 'معاملة مرتبطة بدفعة دين — ' + (changesLinked.join('؛ ') || 'لا تغيير') + ' (المبلغ والنوع والتاريخ والنطاق محمية)');
        commit();
        return ok({ id: oldLinked.id, linked: true });
      }
    }
    const kind = input.kind === 'دخل' ? 'دخل' : input.kind === 'مصروف' ? 'مصروف' : null;
    if (!kind) return err('نوع المعاملة غير صالح');
    const scope = SCOPES.includes(input.scope) ? input.scope : 'شخصي';
    const date = Number.isInteger(input.date) ? input.date : parseISODate(input.date);
    if (!Number.isInteger(date)) return err('تاريخ المعاملة غير صالح');
    const category = String(input.category ?? '').trim();
    if (!category) return err(kind === 'دخل' ? 'اختر نوع الدخل' : 'اختر تصنيف المصروف');
    const note = String(input.note ?? '').trim();
    const sourceName = String(input.sourceName ?? '').trim();
    const paymentMethod = PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'نقدًا';
    const expenseType = kind === 'مصروف' && EXPENSE_TYPES.includes(input.expenseType) ? input.expenseType : '';
    if (input.id) {
      const old = find('transactions', input.id);
      if (!old) return err('المعاملة غير موجودة');
      const amount = parseAmount(input.amount);
      if (amount == null) return err('المبلغ يجب أن يكون رقمًا أكبر من صفر بحد أقصى منزلتين عشريتين');
      const updated = {
        ...old, kind, amount, category, sourceName, expenseType, isEmergency: expenseType === 'مصروف طارئ',
        date, paymentMethod, note, scope, updatedAt: t
      };
      const changes = [];
      if (old.kind !== kind) changes.push(`النوع: ${old.kind} ← ${kind}`);
      if (old.amount !== amount) changes.push(`المبلغ: ${Money.format(old.amount)} ← ${Money.format(amount)}`);
      if (old.category !== category) changes.push(`التصنيف: ${old.category} ← ${category}`);
      if (old.scope !== scope) changes.push(`النطاق: ${old.scope} ← ${scope}`);
      if (old.date !== date) changes.push(`التاريخ: ${Dates.formatShort(old.date)} ← ${Dates.formatShort(date)}`);
      if (old.sourceName !== sourceName) changes.push('تحديث المصدر/الجهة');
      if (old.note !== note) changes.push('تحديث الملاحظة');
      if (old.paymentMethod !== paymentMethod) changes.push(`طريقة الدفع: ${old.paymentMethod} ← ${paymentMethod}`);
      if ((old.expenseType || '') !== expenseType) changes.push(`نوع المصروف: ${old.expenseType || '—'} ← ${expenseType || '—'}`);
      state.transactions = state.transactions.map(x => x.id === old.id ? updated : x);
      audit('معاملة', old.id, 'تعديل', `${old.kind} — ${changes.join('؛ ') || 'تحديث المعاملة'}`);
      commit();
      return ok({ id: old.id });
    }
    const amount = parseAmount(input.amount);
    if (amount == null) return err('المبلغ يجب أن يكون رقمًا أكبر من صفر بحد أقصى منزلتين عشريتين');
    const tx = {
      id: nextId(state.transactions), kind, amount, category, sourceName, expenseType, date, time: null,
      paymentMethod, note, scope, isEmergency: expenseType === 'مصروف طارئ', linkedDebtId: null, linkedPaymentId: null,
      createdAt: t, updatedAt: t
    };
    state.transactions.push(tx);
    audit(kind === 'دخل' ? 'دخل' : 'مصروف', tx.id, 'إضافة', `${kind}: ${category} — ${Money.format(amount)} (${scope}) — ${Dates.formatShort(date)}` + (note ? ` — ${note}` : ''));
    commit();
    return ok({ id: tx.id });
  }

  function deleteTransaction(id) {
    const old = find('transactions', id);
    if (!old) return err('المعاملة غير موجودة');
    if (old.linkedPaymentId != null) return err('هذه المعاملة مرتبطة بدفعة دين ولا يمكن حذفها من شاشة المال منعًا للاحتساب المزدوج.');
    state.transactions = state.transactions.filter(x => x.id !== old.id);
    audit('معاملة', old.id, 'حذف', `حذف ${old.kind}: ${old.category} — ${Money.format(old.amount)} (${old.scope}) — ${Dates.formatShort(old.date)}`);
    commit();
    return ok();
  }

  function saveCategory(input) {
    const name = String(input.name ?? '').trim();
    if (!name) return err('اسم التصنيف مطلوب');
    if (input.id) {
      const old = find('categories', input.id);
      if (!old) return err('التصنيف غير موجود');
      if (old.name === name) return ok({ id: old.id });
      if (state.categories.some(c => c.id !== old.id && !c.isArchived && c.name === name)) return err('يوجد تصنيف بنفس الاسم');
      state.categories = state.categories.map(c => c.id === old.id ? { ...c, name } : c);
      let renamed = 0;
      state.transactions = state.transactions.map(tx => {
        if (tx.kind === 'مصروف' && tx.category === old.name) { renamed++; return { ...tx, category: name }; }
        return tx;
      });
      audit('تصنيف', old.id, 'إعادة تسمية', `«${old.name}» ← «${name}»` + (renamed ? ` — حُدّثت ${renamed} معاملة مرتبطة` : ''));
      commit();
      return ok({ id: old.id });
    }
    if (state.categories.some(c => !c.isArchived && c.name === name)) return err('يوجد تصنيف بنفس الاسم');
    const maxOrder = state.categories.reduce((m, c) => Math.max(m, c.sortOrder ?? 0), 0);
    const cat = { id: nextId(state.categories), name, isDefault: false, isArchived: false, sortOrder: maxOrder + 1 };
    state.categories.push(cat);
    audit('تصنيف', cat.id, 'إضافة', `تصنيف مصروف جديد: «${name}»`);
    commit();
    return ok({ id: cat.id });
  }

  function setCategoryArchived(id, archived) {
    const old = find('categories', id);
    if (!old) return err('التصنيف غير موجود');
    if (old.isDefault && archived) return err('التصنيفات الافتراضية لا يمكن أرشفتها؛ يمكنك إعادة تسميتها فقط.');
    state.categories = state.categories.map(c => c.id === old.id ? { ...c, isArchived: !!archived } : c);
    audit('تصنيف', old.id, archived ? 'أرشفة' : 'استعادة', `«${old.name}»`);
    commit();
    return ok();
  }

  function setBudget(enabled, amountCents, percent) {
    const pct = clamp(intOr(Number(percent), 80), 10, 100);
    if (enabled && !(Number.isInteger(amountCents) && amountCents > 0)) return err('حدد مبلغ الميزانية الشهرية (أكبر من صفر)');
    const prev = state.settings.budgetEnabled ? `مفعّلة: ${Money.format(state.settings.budgetAmountCents)} / تنبيه ${state.settings.budgetAlertPercent}%` : 'غير مفعّلة';
    state.settings = { ...state.settings, budgetEnabled: !!enabled, budgetAmountCents: enabled ? amountCents : 0, budgetAlertPercent: pct };
    const next = enabled ? `مفعّلة: ${Money.format(amountCents)} / تنبيه ${pct}%` : 'غير مفعّلة';
    audit('إعداد', 0, 'تعديل', `الميزانية الشهرية الشخصية: ${prev} ← ${next}`);
    commit();
    return ok();
  }

  // =====================================================================
  // الديون
  // =====================================================================
  function debtDescribe(d) {
    return `${d.direction === 'عليّ' ? 'دين مستحق عليّ' : 'مال مستحق لي'} — ${d.personName} (${d.debtType}): ${Money.format(d.originalAmount)}` +
      (d.dueDate != null ? ` — الاستحقاق ${Dates.formatShort(d.dueDate)}` : '');
  }

  function saveDebt(input) {
    const personName = String(input.personName ?? '').trim();
    if (!personName) return err('اسم الشخص أو الجهة مطلوب');
    const direction = DEBT_DIRECTIONS.includes(input.direction) ? input.direction : 'عليّ';
    const debtType = DEBT_TYPES.includes(input.debtType) ? input.debtType : DEBT_TYPES[0];
    const originalAmount = typeof input.originalAmount === 'number' ? input.originalAmount : Money.parse(String(input.originalAmount ?? ''));
    if (!(Number.isInteger(originalAmount) && originalAmount > 0)) return err('المبلغ الأصلي يجب أن يكون أكبر من صفر (بحد أقصى منزلتين عشريتين)');
    const dateRegistered = Number.isInteger(input.dateRegistered) ? input.dateRegistered : (parseISODate(input.dateRegistered) ?? Dates.todayEpoch());
    const dueDate = input.dueDate == null || input.dueDate === '' ? null : (Number.isInteger(input.dueDate) ? input.dueDate : parseISODate(input.dueDate));
    if (input.dueDate != null && input.dueDate !== '' && !Number.isInteger(dueDate)) return err('تاريخ الاستحقاق غير صالح');
    const notes = String(input.notes ?? '').trim();
    const paymentMethod = PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'نقدًا';
    const t = now();
    if (input.id) {
      const old = find('debts', input.id);
      if (!old) return err('الدين غير موجود');
      const paid = state.debtPayments.filter(p => p.debtId === old.id).reduce((s, p) => s + p.amount, 0);
      if (originalAmount < paid) return err(`المبلغ الأصلي لا يمكن أن يكون أقل من المبلغ المسدد (${Money.format(paid)})`);
      const updated = { ...old, personName, direction, debtType, originalAmount, dateRegistered, dueDate, notes, paymentMethod, archived: originalAmount - paid <= 0, updatedAt: t };
      const changes = [];
      if (old.personName !== personName) changes.push(`الاسم: ${old.personName} ← ${personName}`);
      if (old.direction !== direction) changes.push(`الاتجاه: ${old.direction} ← ${direction}`);
      if (old.debtType !== debtType) changes.push(`النوع: ${old.debtType} ← ${debtType}`);
      if (old.originalAmount !== originalAmount) changes.push(`المبلغ الأصلي: ${Money.format(old.originalAmount)} ← ${Money.format(originalAmount)}`);
      if (old.dueDate !== dueDate) changes.push(`الاستحقاق: ${old.dueDate != null ? Dates.formatShort(old.dueDate) : 'غير محدد'} ← ${dueDate != null ? Dates.formatShort(dueDate) : 'غير محدد'}`);
      if (old.dateRegistered !== dateRegistered) changes.push(`تاريخ التسجيل: ${Dates.formatShort(old.dateRegistered)} ← ${Dates.formatShort(dateRegistered)}`);
      if ((old.notes || '') !== notes) changes.push('تحديث الملاحظات');
      state.debts = state.debts.map(d => d.id === old.id ? updated : d);
      audit('دين', old.id, 'تعديل', changes.join('؛ ') || 'تحديث الدين');
      if (old.archived !== updated.archived) audit('دين', old.id, updated.archived ? 'أرشفة' : 'استعادة', updated.archived ? 'الدين مسدد بالكامل وأُرشف تلقائيًا دون حذفه.' : 'أُعيد الدين إلى القائمة النشطة بعد تعديل المبلغ الأصلي.');
      commit();
      return ok({ id: old.id });
    }
    const debt = {
      id: nextId(state.debts), personName, debtType, direction, originalAmount, dateRegistered, dueDate,
      paymentMethod, notes, archived: false, createdAt: t, updatedAt: t
    };
    state.debts.push(debt);
    audit('دين', debt.id, 'إضافة', debtDescribe(debt));
    commit();
    return ok({ id: debt.id });
  }

  /** إنشاء معاملة مرتبطة بدفعة دين — مرة واحدة فقط لكل دفعة (منع الاحتساب المزدوج) */
  function createLinkedPaymentTransaction(payment, debt, note, paymentMethod) {
    if (state.transactions.some(t => t.linkedPaymentId === payment.id)) return null;
    const paying = debt.direction === 'عليّ';
    const t = now();
    const tx = {
      id: nextId(state.transactions), kind: paying ? 'مصروف' : 'دخل', amount: payment.amount,
      category: paying ? 'سداد دين' : 'تحصيل دين', sourceName: debt.personName, expenseType: paying ? 'مصروف عادي' : '',
      date: payment.date, time: null, paymentMethod: PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : 'نقدًا',
      note: `دفعة ${payment.direction} — ${debt.personName}` + (note ? ` — ${note}` : ''), scope: 'شخصي',
      isEmergency: false, linkedDebtId: debt.id, linkedPaymentId: payment.id, createdAt: t, updatedAt: t
    };
    state.transactions.push(tx);
    audit('معاملة', tx.id, 'إضافة', `معاملة مرتبطة تلقائيًا بدفعة الدين #${payment.id}: ${tx.kind} ${Money.format(tx.amount)} (${tx.category}) — ${debt.personName}`);
    return tx;
  }

  function addDebtPayment(debtId, input = {}) {
    const debt = find('debts', debtId);
    if (!debt) return err('الدين غير موجود');
    const amount = typeof input.amount === 'number' ? input.amount : Money.parse(String(input.amount ?? ''));
    if (!(Number.isInteger(amount) && amount > 0)) return err('مبلغ الدفعة يجب أن يكون أكبر من صفر (بحد أقصى منزلتين عشريتين)');
    const date = input.date == null ? Dates.todayEpoch() : (Number.isInteger(input.date) ? input.date : parseISODate(input.date));
    if (!Number.isInteger(date)) return err('تاريخ الدفعة غير صالح');
    const note = String(input.note ?? '').trim();
    const before = debtStats(debt, state.debtPayments, Dates.todayEpoch());
    const payment = {
      id: nextId(state.debtPayments), debtId: debt.id, amount, date, note,
      direction: debt.direction === 'عليّ' ? 'سداد' : 'تحصيل', linkedTransactionId: null, createdAt: now()
    };
    state.debtPayments.push(payment);
    let linkedTx = null;
    if (input.createLinkedTx) {
      linkedTx = createLinkedPaymentTransaction(payment, debt, note, input.paymentMethod || 'نقدًا');
      if (linkedTx) {
        payment.linkedTransactionId = linkedTx.id;
        state.debtPayments = state.debtPayments.map(p => p.id === payment.id ? payment : p);
      }
    }
    const paid = state.debtPayments.filter(p => p.debtId === debt.id).reduce((s, p) => s + p.amount, 0);
    const remaining = Math.max(0, debt.originalAmount - paid);
    const finished = remaining <= 0;
    state.debts = state.debts.map(d => d.id === debt.id ? { ...d, archived: finished, updatedAt: now() } : d);
    audit('دين', debt.id, 'دفعة', `${payment.direction} ${Money.format(amount)} — ${debt.personName}${note ? ` (${note})` : ''} — المتبقي قبل: ${Money.format(before.remaining)} ← بعد: ${Money.format(remaining)}` + (linkedTx ? ` — معاملة مرتبطة #${linkedTx.id}` : ' — دون معاملة مالية مرتبطة'));
    if (finished) audit('دين', debt.id, 'أرشفة', `سُدد الدين «${debt.personName}» بالكامل وأُرشف تلقائيًا دون حذفه.`);
    commit();
    return ok({ id: payment.id, remaining, archived: finished, linkedTransactionId: payment.linkedTransactionId });
  }

  function deleteDebt(id) {
    const old = find('debts', id);
    if (!old) return err('الدين غير موجود');
    const count = state.debtPayments.filter(p => p.debtId === old.id).length;
    if (count > 0) return err('لا يمكن حذف دين له دفعات مسجلة؛ يمكنك تعديله أو إبقاؤه مؤرشفًا بعد سداده.');
    state.debts = state.debts.filter(d => d.id !== old.id);
    audit('دين', old.id, 'حذف', `حذف دين: ${old.personName} — ${Money.format(old.originalAmount)} (${old.direction})`);
    commit();
    return ok();
  }

  // =====================================================================
  // المحل: المنتجات والعمليات (لا تُنشئ معاملات مالية تلقائيًا)
  // =====================================================================
  function saveProduct(input) {
    const name = String(input.name ?? '').trim();
    if (!name) return err('اسم المنتج مطلوب');
    const category = PRODUCT_CATEGORIES.includes(input.category) ? input.category : PRODUCT_CATEGORIES[PRODUCT_CATEGORIES.length - 1];
    const costPrice = typeof input.costPrice === 'number' ? input.costPrice : parseMoneyFlexible(input.costPrice);
    const salePrice = typeof input.salePrice === 'number' ? input.salePrice : parseMoneyFlexible(input.salePrice);
    if (costPrice == null || salePrice == null) return err('الأسعار يجب أن تكون أرقامًا غير سالبة (منزلتان عشريتان كحد أقصى)');
    const stockQty = clamp(intOr(Number(input.stockQty), 0), 0, 1_000_000);
    const minStock = clamp(intOr(Number(input.minStock), 2), 0, 1_000_000);
    const sku = String(input.sku ?? '').trim();
    const barcode = String(input.barcode ?? '').trim().slice(0, 120);
    const notes = String(input.notes ?? '').trim();
    const isActive = input.isActive === undefined ? true : !!input.isActive;
    const t = now();
    if (input.id) {
      const old = find('products', input.id);
      if (!old) return err('المنتج غير موجود');
      const updated = { ...old, name, category, sku, barcode, costPrice, salePrice, stockQty, minStock, notes, isActive, updatedAt: t };
      const changes = [];
      if (old.name !== name) changes.push(`الاسم: ${old.name} ← ${name}`);
      if (old.category !== category) changes.push(`التصنيف: ${old.category} ← ${category}`);
      if ((old.barcode || '') !== barcode) changes.push(`الباركود: ${old.barcode || 'بدون'} ← ${barcode || 'بدون'}`);
      if (old.costPrice !== costPrice) changes.push(`التكلفة: ${Money.format(old.costPrice)} ← ${Money.format(costPrice)}`);
      if (old.salePrice !== salePrice) changes.push(`سعر البيع: ${Money.format(old.salePrice)} ← ${Money.format(salePrice)}`);
      if (old.stockQty !== stockQty) changes.push(`الكمية: ${old.stockQty} ← ${stockQty} (جرد/تعديل يدوي)`);
      if (old.minStock !== minStock) changes.push(`حد التنبيه: ${old.minStock} ← ${minStock}`);
      if (old.notes !== notes) changes.push('تحديث الملاحظات');
      if (old.isActive !== isActive) changes.push(isActive ? 'إعادة تفعيل المنتج' : 'أرشفة المنتج');
      state.products = state.products.map(p => p.id === old.id ? updated : p);
      audit('مخزون', old.id, 'تعديل', changes.join('؛ ') || 'تحديث المنتج');
      commit();
      return ok({ id: old.id });
    }
    const product = {
      id: nextId(state.products), name, category, sku, barcode, costPrice, salePrice, stockQty, minStock, notes, isActive, createdAt: t, updatedAt: t
    };
    state.products.push(product);
    audit('مخزون', product.id, 'إضافة', `إضافة منتج: ${name} (${category}) — الكمية ${stockQty}، التكلفة ${Money.format(costPrice)}، سعر البيع ${Money.format(salePrice)}${barcode ? `، الباركود ${barcode}` : ''}`);
    commit();
    return ok({ id: product.id });
  }

  function setProductActive(id, active) {
    const old = find('products', id);
    if (!old) return err('المنتج غير موجود');
    state.products = state.products.map(p => p.id === old.id ? { ...p, isActive: !!active, updatedAt: now() } : p);
    audit('مخزون', old.id, active ? 'تفعيل' : 'أرشفة', `${active ? 'إعادة تفعيل' : 'أرشفة'} المنتج: ${old.name}`);
    commit();
    return ok();
  }

  function opSummary(op) {
    return `${op.type}: ${op.itemName} × ${op.quantity} — المبلغ ${Money.format(op.totalAmount)}، التكلفة ${Money.format(op.totalCost)}، الربح ${Money.format(op.profit)}`;
  }

  function saveShopOperation(input) {
    const type = OPERATION_TYPES.includes(input.type) ? input.type : null;
    if (!type) return err('نوع العملية غير صالح');
    const itemName = String(input.itemName ?? '').trim();
    if (!itemName) return err('اسم السلعة أو وصف التصليح مطلوب');
    const quantity = Number(input.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) return err('الكمية يجب أن تكون 1 على الأقل');
    const unitPrice = typeof input.unitPrice === 'number' ? input.unitPrice : parseMoneyFlexible(input.unitPrice);
    const unitCostInput = typeof input.unitCost === 'number' ? input.unitCost : parseMoneyFlexible(input.unitCost);
    const additionalCost = typeof input.additionalCost === 'number' ? input.additionalCost : parseMoneyFlexible(input.additionalCost);
    if (unitPrice == null || unitCostInput == null || additionalCost == null) return err('المبالغ يجب أن تكون أرقامًا غير سالبة (منزلتان عشريتان كحد أقصى)');
    const date = input.date == null ? Dates.todayEpoch() : (Number.isInteger(input.date) ? input.date : parseISODate(input.date));
    if (!Number.isInteger(date)) return err('تاريخ العملية غير صالح');
    const productId = input.productId != null && input.productId !== '' ? Number(input.productId) : null;
    const partsNote = String(input.partsNote ?? '').trim();
    const customerName = String(input.customerName ?? '').trim();
    const note = String(input.note ?? '').trim();
    const paymentMethod = PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'نقدًا';
    const t = now();

    if (input.id) {
      const old = find('shopOperations', input.id);
      if (!old) return err('العملية غير موجودة');
      // 1) إرجاع الكمية القديمة إلى المخزون
      let products = state.products;
      if (old.productId != null) {
        products = products.map(p => p.id === old.productId ? { ...p, stockQty: p.stockQty + old.quantity, updatedAt: t } : p);
      }
      // 2) التحقق من الكمية الجديدة
      const product = productId != null ? products.find(p => p.id === productId) : null;
      if (productId != null && !product) return err('المنتج المحدد غير موجود');
      if (product && product.stockQty < quantity) return err(`الكمية المطلوبة (${quantity}) أكبر من المخزون المتاح (${product.stockQty}) للسلعة: ${product.name}`);
      const unitCost = product ? product.costPrice : unitCostInput;
      const { totalAmount, totalCost, profit } = operationTotals(unitPrice, unitCost, quantity, additionalCost);
      if (product) products = products.map(p => p.id === product.id ? { ...p, stockQty: p.stockQty - quantity, updatedAt: t } : p);
      const updated = {
        ...old, type, date, itemName, productId: product ? product.id : null, quantity, unitPrice, unitCost,
        additionalCost, partsNote, customerName, paymentMethod, note, totalAmount, totalCost, profit
      };
      state.products = products;
      state.shopOperations = state.shopOperations.map(o => o.id === old.id ? updated : o);
      audit('عملية', old.id, 'تعديل', `السجل السابق: ${opSummary(old)} ← الجديد: ${opSummary(updated)}` + (product ? ` — خُصمت ${quantity} من مخزون ${product.name}` : ''));
      commit();
      return ok({ id: old.id });
    }

    const product = productId != null ? state.products.find(p => p.id === productId) : null;
    if (productId != null && !product) return err('المنتج المحدد غير موجود');
    if (product && product.stockQty < quantity) return err(`الكمية المطلوبة (${quantity}) أكبر من المخزون المتاح (${product.stockQty}) للسلعة: ${product.name}`);
    const unitCost = product ? product.costPrice : unitCostInput;
    const { totalAmount, totalCost, profit } = operationTotals(unitPrice, unitCost, quantity, additionalCost);
    const op = {
      id: nextId(state.shopOperations), type, date, time: null, itemName, productId: product ? product.id : null,
      quantity, unitPrice, unitCost, additionalCost, partsNote, customerName, paymentMethod, note,
      totalAmount, totalCost, profit, createdAt: t
    };
    state.shopOperations.push(op);
    if (product) {
      state.products = state.products.map(p => p.id === product.id ? { ...p, stockQty: p.stockQty - quantity, updatedAt: t } : p);
    }
    audit('عملية', op.id, 'إضافة', `تسجيل ${opSummary(op)}` + (product ? ` — خُصمت ${quantity} من مخزون ${product.name}` : ' — بدون خصم مخزون') + ' — دون إنشاء معاملة مالية تلقائيًا');
    commit();
    return ok({ id: op.id });
  }

  function deleteShopOperation(id) {
    const old = find('shopOperations', id);
    if (!old) return err('العملية غير موجودة');
    const t = now();
    if (old.productId != null) {
      state.products = state.products.map(p => p.id === old.productId ? { ...p, stockQty: p.stockQty + old.quantity, updatedAt: t } : p);
    }
    state.shopOperations = state.shopOperations.filter(o => o.id !== old.id);
    audit('عملية', old.id, 'حذف', `حذف عملية (${opSummary(old)}) — التاريخ ${Dates.formatShort(old.date)}` + (old.productId != null ? ` — أُعيدت ${old.quantity} وحدة إلى المخزون` : ''));
    commit();
    return ok();
  }

  // =====================================================================
  // العادات
  // =====================================================================
  function toggleHabit(habitId, day = Dates.todayEpoch()) {
    const habit = find('habits', habitId);
    if (!habit) return err('العادة غير موجودة');
    const existing = state.habitLogs.find(l => l.habitId === habit.id && l.date === day);
    let completed;
    if (existing) {
      completed = !existing.completed;
      state.habitLogs = state.habitLogs.map(l => l.id === existing.id ? { ...l, completed, updatedAt: now() } : l);
    } else {
      completed = true;
      state.habitLogs.push({ id: nextId(state.habitLogs), habitId: habit.id, date: day, completed: true, updatedAt: now() });
    }
    commit();
    return ok({ completed });
  }

  function saveHabit(input) {
    const title = String(input.title ?? '').trim();
    if (!title) return err('اسم العادة مطلوب');
    const description = String(input.description ?? '').trim();
    const isFixed = !!input.isFixed;
    const isActive = input.isActive === undefined ? true : !!input.isActive;
    if (input.id) {
      const old = find('habits', input.id);
      if (!old) return err('العادة غير موجودة');
      const updated = { ...old, title, description, isFixed, isActive };
      state.habits = state.habits.map(h => h.id === old.id ? updated : h);
      audit('عادة', old.id, 'تعديل', `«${old.title}»` + (old.title !== title ? ` ← «${title}»` : '') + (old.isActive !== isActive ? (isActive ? ' — إعادة تفعيل' : ' — إيقاف مؤقت') : '') + (old.isFixed !== isFixed ? (isFixed ? ' — عادة ثابتة محمية' : ' — عادة مرنة') : ''));
      commit();
      return ok({ id: old.id });
    }
    const maxOrder = state.habits.reduce((m, h) => Math.max(m, h.sortOrder ?? 0), 0);
    const habit = { id: nextId(state.habits), title, description, isActive, isFixed, sortOrder: maxOrder + 1, createdAt: now() };
    state.habits.push(habit);
    audit('عادة', habit.id, 'إضافة', `عادة جديدة: «${title}»` + (isFixed ? ' (ثابتة محمية)' : ''));
    commit();
    return ok({ id: habit.id });
  }

  function setHabitActive(id, active) {
    const old = find('habits', id);
    if (!old) return err('العادة غير موجودة');
    state.habits = state.habits.map(h => h.id === old.id ? { ...h, isActive: !!active } : h);
    audit('عادة', old.id, active ? 'تفعيل' : 'إيقاف', `${active ? 'إعادة تفعيل' : 'إيقاف مؤقت لـ'} عادة «${old.title}»`);
    commit();
    return ok();
  }

  // =====================================================================
  // الطوارئ
  // =====================================================================
  function saveEmergency(input) {
    const title = String(input.title ?? '').trim();
    if (!title) return err('عنوان العمل الطارئ مطلوب');
    const expectedDurationMin = parseIntIn(input.expectedDurationMin, 1, 1440);
    if (expectedDurationMin == null) return err('المدة المتوقعة يجب أن تكون بين 1 و1440 دقيقة');
    const dueDate = Number.isInteger(input.dueDate) ? input.dueDate : parseISODate(input.dueDate);
    if (!Number.isInteger(dueDate)) return err('تاريخ العمل الطارئ غير صالح');
    let dueTime = null;
    if (input.dueTime != null && input.dueTime !== '') {
      dueTime = typeof input.dueTime === 'number' ? input.dueTime : (() => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(input.dueTime)); if (!m) return null; const v = Number(m[1]) * 60 + Number(m[2]); return v >= 0 && v < 1440 ? v : null; })();
      if (dueTime == null) return err('وقت العمل الطارئ غير صالح');
    }
    const type = EMERGENCY_TYPES.includes(input.type) ? input.type : EMERGENCY_TYPES[EMERGENCY_TYPES.length - 1];
    const urgency = URGENCIES.includes(input.urgency) ? input.urgency : 'عاجل';
    const description = String(input.description ?? '').trim();
    const t = now();
    if (input.id) {
      const old = find('emergencies', input.id);
      if (!old) return err('العمل الطارئ غير موجود');
      const status = EMERGENCY_STATUSES.includes(input.status) ? input.status : old.status;
      const updated = {
        ...old, title, description, type, urgency, dueDate, dueTime, expectedDurationMin, status,
        completedAt: status === 'منجز' ? (old.completedAt ?? t) : null, outcome: status === 'منجز' ? (old.outcome || '') : ''
      };
      const changes = [];
      if (old.title !== title) changes.push(`العنوان: «${old.title}» ← «${title}»`);
      if (old.dueDate !== dueDate || old.dueTime !== dueTime) changes.push(`الاستحقاق: ${Dates.formatShort(old.dueDate)}${old.dueTime != null ? ' ' + Dates.formatTime(old.dueTime) : ''} ← ${Dates.formatShort(dueDate)}${dueTime != null ? ' ' + Dates.formatTime(dueTime) : ''}`);
      if (old.type !== type) changes.push(`النوع: ${old.type} ← ${type}`);
      if (old.urgency !== urgency) changes.push(`الاستعجال: ${old.urgency} ← ${urgency}`);
      if (old.expectedDurationMin !== expectedDurationMin) changes.push(`المدة المتوقعة: ${old.expectedDurationMin} د ← ${expectedDurationMin} د`);
      if (old.status !== status) changes.push(`الحالة: ${old.status} ← ${status}`);
      if (old.description !== description) changes.push('تحديث الوصف');
      state.emergencies = state.emergencies.map(e => e.id === old.id ? updated : e);
      audit('طارئ', old.id, 'تعديل', changes.join('؛ ') || 'تحديث العمل الطارئ');
      commit();
      return ok({ id: old.id });
    }
    const e = {
      id: nextId(state.emergencies), title, description, type, urgency, dueDate, dueTime, expectedDurationMin,
      status: 'مفتوح', completedAt: null, outcome: '', actualDurationMin: null, createdAt: t
    };
    state.emergencies.push(e);
    audit('طارئ', e.id, 'إضافة', `تسجيل عمل طارئ: ${title} — ${type} / ${urgency} — الاستحقاق ${Dates.formatShort(dueDate)}${dueTime != null ? ' ' + Dates.formatTime(dueTime) : ''} — المدة المتوقعة ${expectedDurationMin} د`);
    commit();
    return ok({ id: e.id });
  }

  function completeEmergency(id, input = {}) {
    const old = find('emergencies', id);
    if (!old) return err('العمل الطارئ غير موجود');
    const outcome = String(input.outcome ?? '').trim();
    const actual = input.actualDurationMin != null && input.actualDurationMin !== '' ? parseIntIn(input.actualDurationMin, 0, 1440) : null;
    const updated = { ...old, status: 'منجز', completedAt: now(), outcome: outcome || old.outcome || '', actualDurationMin: actual };
    state.emergencies = state.emergencies.map(e => e.id === old.id ? updated : e);
    audit('طارئ', old.id, 'إنجاز', `إنجاز «${old.title}»` + (actual != null ? ` — الوقت الفعلي ${actual} د` : '') + (outcome ? ` — النتيجة: ${outcome}` : ''));
    commit();
    return ok();
  }

  function reopenEmergency(id) {
    const old = find('emergencies', id);
    if (!old) return err('العمل الطارئ غير موجود');
    state.emergencies = state.emergencies.map(e => e.id === old.id ? { ...e, status: 'مفتوح', completedAt: null } : e);
    audit('طارئ', old.id, 'إعادة فتح', `إعادة فتح «${old.title}»`);
    commit();
    return ok();
  }

  function deleteEmergency(id) {
    const old = find('emergencies', id);
    if (!old) return err('العمل الطارئ غير موجود');
    state.emergencies = state.emergencies.filter(e => e.id !== old.id);
    audit('طارئ', old.id, 'حذف', `حذف العمل الطارئ «${old.title}» (${old.status}) — قرار يدوي من المستخدم`);
    commit();
    return ok();
  }

  /** إعادة جدولة العمل الطارئ نفسه: بسبب مكتوب إلزاميًا، ويعود إلى حالة «مفتوح». لا نقل تلقائي */
  function rescheduleEmergency(id, newDate, newTime, reason) {
    const old = find('emergencies', id);
    if (!old) return err('العمل الطارئ غير موجود');
    const day = Number.isInteger(newDate) ? newDate : parseISODate(newDate);
    if (!Number.isInteger(day)) return err('اختر الموعد الجديد');
    let time = null;
    if (newTime != null && newTime !== '') {
      if (typeof newTime === 'number') time = newTime;
      else {
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(newTime));
        time = m ? Number(m[1]) * 60 + Number(m[2]) : null;
      }
      if (time == null || time < 0 || time >= 1440) return err('الوقت الجديد غير صالح');
    }
    const why = String(reason ?? '').trim();
    if (!why) return err('سبب إعادة الجدولة مطلوب — لن يُنقل أي عمل دون سبب مكتوب');
    if (day === old.dueDate && time === old.dueTime) return err('الموعد الجديد مطابق للموعد الحالي');
    const updated = { ...old, dueDate: day, dueTime: time, status: 'مفتوح', completedAt: null };
    state.emergencies = state.emergencies.map(e => e.id === old.id ? updated : e);
    const oldLabel = `${Dates.formatShort(old.dueDate)}${old.dueTime != null ? ' ' + Dates.formatTime(old.dueTime) : ''}`;
    const newLabel = `${Dates.formatShort(day)}${time != null ? ' ' + Dates.formatTime(time) : ''}`;
    audit('طارئ', old.id, 'إعادة جدولة', `«${old.title}»: ${oldLabel} ← ${newLabel} — السبب: ${why} — بموافقة المستخدم، دون إلغاء أو نقل تلقائي`);
    commit();
    return ok({ day, time });
  }

  // =====================================================================
  // الملاحظات
  // =====================================================================
  function resolveNoteLink(linkType, linkedId) {
    if (linkType === 'لا شيء' || !linkType) return { linkedType: 'لا شيء', linkedId: null, linkedLabel: '' };
    if (linkType === 'يوم') {
      const day = Number.isInteger(linkedId) ? linkedId : parseISODate(linkedId);
      if (!Number.isInteger(day)) throw new Error('اختر اليوم المرتبط بالملاحظة');
      return { linkedType: 'يوم', linkedId: day, linkedLabel: Dates.formatShort(day) };
    }
    const id = Number(linkedId);
    if (!Number.isInteger(id) || id <= 0) throw new Error('اختر العنصر المرتبط بالملاحظة');
    if (linkType === 'مهمة') {
      const t = find('tasks', id);
      if (!t) throw new Error('المهمة المرتبطة غير موجودة');
      return { linkedType: 'مهمة', linkedId: id, linkedLabel: t.title };
    }
    if (linkType === 'دين') {
      const d = find('debts', id);
      if (!d) throw new Error('الدين المرتبط غير موجود');
      return { linkedType: 'دين', linkedId: id, linkedLabel: `${d.personName} — ${Money.format(d.originalAmount)}` };
    }
    if (linkType === 'مصروف') {
      const tx = find('transactions', id);
      if (!tx) throw new Error('المعاملة المرتبطة غير موجودة');
      return { linkedType: 'مصروف', linkedId: id, linkedLabel: `${tx.kind}: ${tx.category} — ${Money.format(tx.amount)}` };
    }
    throw new Error('نوع الارتباط غير صالح');
  }

  function saveNote(input) {
    const content = String(input.content ?? '').trim();
    if (!content) return err('نص الملاحظة مطلوب');
    const title = String(input.title ?? '').trim();
    const category = NOTE_CATEGORIES.includes(input.category) ? input.category : NOTE_CATEGORIES[0];
    const linkType = NOTE_LINK_TYPES.includes(input.linkType) ? input.linkType : 'لا شيء';
    let link;
    try { link = resolveNoteLink(linkType, input.linkedId); } catch (e) { return err(e.message); }
    const t = now();
    if (input.id) {
      const old = find('notes', input.id);
      if (!old) return err('الملاحظة غير موجودة');
      const updated = { ...old, title, content, category, ...link, updatedAt: t };
      state.notes = state.notes.map(n => n.id === old.id ? updated : n);
      audit('ملاحظة', old.id, 'تعديل', `تعديل ملاحظة${title ? `: «${title}»` : ''} — ${category}`);
      commit();
      return ok({ id: old.id });
    }
    const date = Number.isInteger(input.date) ? input.date : (parseISODate(input.date) ?? Dates.todayEpoch());
    const note = { id: nextId(state.notes), title, content, category, date, ...link, createdAt: t, updatedAt: t };
    state.notes.push(note);
    audit('ملاحظة', note.id, 'إضافة', `ملاحظة جديدة${title ? `: «${title}»` : ''} — ${category}`);
    commit();
    return ok({ id: note.id });
  }

  function deleteNote(id) {
    const old = find('notes', id);
    if (!old) return err('الملاحظة غير موجودة');
    state.notes = state.notes.filter(n => n.id !== old.id);
    audit('ملاحظة', old.id, 'حذف', `حذف ملاحظة${old.title ? `: «${old.title}»` : ''}`);
    commit();
    return ok();
  }

  // =====================================================================
  // مراجعة اليوم + ملاحظات الشهر
  // =====================================================================
  function saveReview(input, date = Dates.todayEpoch()) {
    const day = Number.isInteger(date) ? date : parseISODate(date);
    if (!Number.isInteger(day)) return err('تاريخ المراجعة غير صالح');
    const had = !!input.hadEmergencies;
    const review = {
      id: 0, date: day, hadEmergencies: had,
      impactNote: had ? String(input.impactNote ?? '').trim() : '',
      win: String(input.win ?? '').trim(), lesson: String(input.lesson ?? '').trim(),
      tomorrowFocus: String(input.tomorrowFocus ?? '').trim(), updatedAt: now()
    };
    const old = state.reviews.find(r => r.date === day);
    if (old) {
      state.reviews = state.reviews.map(r => r.date === day ? { ...r, ...review, id: r.id } : r);
    } else {
      state.reviews.push({ ...review, id: nextId(state.reviews) });
    }
    state.reviews = state.reviews.map(r => r.date === day ? r : r);
    audit('مراجعة', day, old ? 'تحديث' : 'إضافة', `مراجعة يوم ${Dates.formatShort(day)} — أعمال مستجدة: ${had ? 'نعم' : 'لا'}` + (review.win ? ` — أفضل إنجاز: ${review.win}` : ''));
    commit();
    return ok();
  }

  function saveMonthNote(year, month, notes, challenges) {
    const y = Number(year), m = Number(month);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return err('الشهر غير صالح');
    const note = { year: y, month: m, notes: String(notes ?? '').trim(), challenges: String(challenges ?? '').trim(), updatedAt: now() };
    const old = state.monthNotes.find(n => n.year === y && n.month === m);
    state.monthNotes = old ? state.monthNotes.map(n => n.year === y && n.month === m ? note : n) : [...state.monthNotes, note];
    audit('ملاحظات الشهر', 0, old ? 'تحديث' : 'إضافة', `ملاحظات ${Dates.formatMonthYear(y, m)}`);
    commit();
    return ok();
  }

  // =====================================================================
  // الإعدادات
  // =====================================================================
  function setTheme(mode) {
    if (!['system', 'light', 'dark'].includes(mode)) return err('وضع المظهر غير صالح');
    state.settings = { ...state.settings, themeMode: mode };
    commit();
    return ok();
  }

  function setSafetyValve(option) {
    if (!SAFETY_VALVE_OPTIONS.includes(option)) return err('خيار صمام الأمان غير صالح');
    const prev = state.settings.safetyValve;
    if (prev === option) return ok();
    state.settings = { ...state.settings, safetyValve: option };
    audit('إعداد', 0, 'تعديل', `صمام الأمان الأسبوعي: ${prev} ← ${option}`);
    commit();
    return ok();
  }

  function setReviewTime(minutes) {
    const m = parseIntIn(minutes, 0, 1439);
    if (m == null) return err('وقت المراجعة غير صالح');
    state.settings = { ...state.settings, reviewTimeMin: m };
    commit();
    return ok();
  }

  function setDebtAlertDays(days) {
    const d = parseIntIn(days, 0, 60);
    if (d == null) return err('عدد أيام التنبيه يجب أن يكون بين 0 و60');
    state.settings = { ...state.settings, debtAlertDays: d };
    audit('إعداد', 0, 'تعديل', `تنبيه الديون قبل الاستحقاق: ${d} يوم`);
    commit();
    return ok();
  }

  function setNumeralStyle(style) {
    if (!['latin', 'arabic'].includes(style)) return err('نمط الأرقام غير صالح');
    if (state.settings.numeralStyle === style) return ok();
    state.settings = { ...state.settings, numeralStyle: style };
    audit('إعداد', 0, 'تعديل', `نمط عرض الأرقام: ${style === 'arabic' ? 'عربية-هندية (٠١٢٣)' : 'لاتينية (0123)'}`);
    commit();
    return ok();
  }

  function setHijriEnabled(enabled) {
    state.settings = { ...state.settings, hijriEnabled: !!enabled };
    audit('إعداد', 0, 'تعديل', `التقويم الهجري الثانوي: ${enabled ? 'مفعّل' : 'مخفي'}`);
    commit();
    return ok();
  }

  function setNotifications(enabled) {
    state.settings = { ...state.settings, notificationsEnabled: !!enabled };
    audit('إعداد', 0, 'تعديل', `إشعارات التذكير: ${enabled ? 'مفعّلة' : 'متوقفة'}`);
    commit();
    return ok();
  }

  function setNotifyTime(minutes) {
    const m = parseIntIn(minutes, 0, 1439);
    if (m == null) return err('وقت التذكير غير صالح');
    state.settings = { ...state.settings, notifyTimeMin: m };
    commit();
    return ok();
  }

  const NOTIFY_SWITCHES = {
    notifyTaskItems: 'تذكير المهام في وقتها المحدد',
    notifyScheduleItems: 'تذكير بنود الجدول في وقت بدايتها',
    notifyLowStock: 'تنبيه المخزون المنخفض',
    autoBackupEnabled: 'النسخ الاحتياطي التلقائي داخل المتصفح'
  };

  /** يعدّل مفاتيح التذكير والنسخ التلقائي */
  function setNotifyOptions(patch = {}) {
    const next = { ...state.settings };
    const parts = [];
    for (const [k, label] of Object.entries(NOTIFY_SWITCHES)) {
      if (!(k in patch)) continue;
      const v = !!patch[k];
      if (next[k] === v) continue;
      next[k] = v;
      parts.push(`${label}: ${v ? 'مفعّل' : 'متوقف'}`);
    }
    if (!parts.length) return ok();
    state.settings = next;
    audit('إعداد', 0, 'تعديل', parts.join('؛ '));
    commit();
    return ok();
  }

  // =====================================================================
  // النسخ الاحتياطي والتصدير
  // =====================================================================
  function snapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  function exportObject() {
    return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: new Date(now()).toISOString(), data: snapshot() };
  }

  function exportJson() {
    return JSON.stringify(exportObject(), null, 1);
  }

  function csvCell(v) {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportTransactionsCsv() {
    const header = ['المعرّف', 'النوع', 'المبلغ (دج)', 'النطاق', 'التصنيف', 'المصدر/الجهة', 'نوع المصروف', 'التاريخ', 'تاريخ ISO', 'طريقة الدفع', 'ملاحظة', 'مرتبطة بدفعة دين', 'رقم الدفعة', 'التصنيف المرتبط'];
    const rows = [...state.transactions].sort((a, b) => a.date - b.date || a.id - b.id).map(t => [
      t.id, t.kind, (t.amount / 100).toFixed(2), t.scope, t.category, t.sourceName || '', t.expenseType || '',
      Dates.formatShort(t.date), isoDate(t.date), t.paymentMethod || '', t.note || '',
      t.linkedPaymentId != null ? 'نعم' : 'لا', t.linkedPaymentId ?? '', t.linkedDebtId ?? ''
    ]);
    return '\uFEFF' + [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  function counts() {
    return {
      goals: state.goals.length, tasks: state.tasks.length, schedule: state.schedule.length, habits: state.habits.length,
      transactions: state.transactions.length, debts: state.debts.length, debtPayments: state.debtPayments.length,
      products: state.products.length, shopOperations: state.shopOperations.length, emergencies: state.emergencies.length,
      notes: state.notes.length, audit: state.audit.length
    };
  }

  function importJson(text) {
    let parsed;
    try { parsed = JSON.parse(String(text ?? '')); } catch (e) { return err('تعذر قراءة الملف: ليس ملف JSON صالحًا'); }
    const wrapped = isObj(parsed) && parsed.app === BACKUP_APP && isObj(parsed.data);
    const data = wrapped ? parsed.data : parsed;
    if (wrapped && parsed.format !== BACKUP_FORMAT) return err(`صيغة النسخة الاحتياطية (${parsed.format}) غير مدعومة في هذا الإصدار`);
    if (!isObj(data)) return err('ملف النسخة الاحتياطية غير صالح');
    const required = ['goals', 'tasks', 'schedule', 'habits', 'categories', 'settings'];
    for (const k of required) {
      if (k === 'settings' ? !isObj(data.settings) : !Array.isArray(data[k])) return err(`الملف لا يحتوي على بيانات «${k}» المطلوبة — قد لا يكون نسخة احتياطية من مذكرتي 2027`);
    }
    if (!Array.isArray(data.tasks) || !Array.isArray(data.goals)) return err('ملف النسخة الاحتياطية غير مكتمل');
    let next;
    try { next = normalizeState(data); } catch (e) { return err(e.message || 'ملف النسخة الاحتياطية غير صالح'); }
    // تحقق أساسي من بنية العناصر
    for (const list of ['goals', 'tasks', 'transactions', 'debts', 'debtPayments', 'habitLogs', 'emergencies', 'notes', 'products', 'shopOperations', 'schedule', 'habits', 'categories', 'audit']) {
      if (next[list].some(x => typeof x.id !== 'number')) return err(`بيانات غير صالحة في القسم «${list}»`);
    }
    state = next;
    audit('النظام', 0, 'استيراد', `استيراد نسخة احتياطية: ${counts().goals} هدفًا، ${counts().tasks} مهمة، ${counts().transactions} معاملة، ${counts().debts} دينًا`);
    commit();
    return ok({ counts: counts() });
  }

  function resetToSeed() {
    state = freshState();
    commit();
    return ok();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    get state() { return state; },
    subscribe, snapshot, exportObject, exportJson, exportTransactionsCsv, importJson, resetToSeed, counts,
    // tasks
    saveTask, toggleTask, deleteTask, postponeTask,
    // schedule
    saveScheduleItem, deleteScheduleItem, setScheduleActive, syncScheduleTasks,
    // goals
    saveGoal, updateGoalProgress, deleteGoal,
    // finance
    saveTransaction, deleteTransaction, saveCategory, setCategoryArchived, setBudget,
    // debts
    saveDebt, addDebtPayment, deleteDebt,
    // shop
    saveProduct, setProductActive, saveShopOperation, deleteShopOperation,
    // habits
    toggleHabit, saveHabit, setHabitActive,
    // emergencies
    saveEmergency, completeEmergency, reopenEmergency, deleteEmergency, rescheduleEmergency,
    // notes & reviews
    saveNote, deleteNote, saveReview, saveMonthNote,
    // settings
    setTheme, setSafetyValve, setReviewTime, setDebtAlertDays,
    setNumeralStyle, setHijriEnabled, setNotifications, setNotifyTime, setNotifyOptions
  };
}
