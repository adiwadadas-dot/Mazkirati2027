// calc.js — حسابات نقية (بلا وصول للواجهة أو التخزين) تُستخدم في الشاشات وفي اختبارات Node
import { Dates, Money, clamp, fractionText, fromEpochDay, toEpochDay, daysInMonth } from './core.js';

// ------------------------------ فترات ------------------------------
/** بداية الأسبوع (السبت) لليوم المعطى */
export function weekStartOf(epochDay) {
  return epochDay - Dates.dayIndex(epochDay);
}
export function monthRange(year, month) {
  return [toEpochDay(year, month, 1), toEpochDay(year, month, daysInMonth(year, month))];
}
export function yearRange(year) {
  return [toEpochDay(year, 1, 1), toEpochDay(year, 12, 31)];
}
export function ymOfEpoch(epoch) {
  const p = fromEpochDay(epoch);
  return `${p.y}-${String(p.m).padStart(2, '0')}`;
}
export function parseYm(key) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return { year: y, month: mo };
}
export function shiftYm(key, delta) {
  const p = parseYm(key) || { year: 2027, month: 1 };
  const idx = p.year * 12 + (p.month - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}
export function freqText(part, total) {
  return fractionText(part, total);
}

// ------------------------------ المال ------------------------------
/** مجموع المعاملات (بالسنتيم) لنوع ونطاق وفترة محددة */
export function txSum(tx, kind, from, to, scope = null) {
  let s = 0;
  for (const t of tx || []) {
    if (t.kind === kind && t.date >= from && t.date <= to && (scope == null || t.scope === scope)) s += t.amount;
  }
  return s;
}

/** ملخص مالي لفترة: شخصي + محل */
export function rangeSums(tx, from, to) {
  const incP = txSum(tx, 'دخل', from, to, 'شخصي');
  const expP = txSum(tx, 'مصروف', from, to, 'شخصي');
  const incS = txSum(tx, 'دخل', from, to, 'المحل');
  const expS = txSum(tx, 'مصروف', from, to, 'المحل');
  return {
    incP, expP, incS, expS,
    netP: incP - expP, netS: incS - expS,
    incTotal: incP + incS, expTotal: expP + expS,
    netTotal: incP - expP + incS - expS
  };
}

function groupDesc(tx, kind, from, to, scope = null) {
  const map = new Map();
  for (const t of tx || []) {
    if (t.kind !== kind || t.date < from || t.date > to) continue;
    if (scope != null && t.scope !== scope) continue;
    const key = (t.category || '').trim() || 'أخرى';
    map.set(key, (map.get(key) || 0) + t.amount);
  }
  return [...map.entries()].filter(([, v]) => v > 0).map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
}

/** مصروفات الفترة مجمعة حسب التصنيف تنازليًا */
export function expensesByCategory(tx, from, to, scope = null) {
  return groupDesc(tx, 'مصروف', from, to, scope);
}

/** دخل الفترة مجمعة حسب النوع تنازليًا */
export function incomeByType(tx, from, to, scope = null) {
  return groupDesc(tx, 'دخل', from, to, scope);
}

export function budgetState(spentCents, settings) {
  const s = settings || {};
  const amount = s.budgetAmountCents || 0;
  const enabled = !!s.budgetEnabled && amount > 0;
  const percent = clamp(s.budgetAlertPercent || 80, 10, 100);
  const pct = enabled ? Math.floor((spentCents * 100) / amount) : 0;
  return { enabled, amount, percent, pct, spent: spentCents, reached: enabled && pct >= percent, ratio: enabled ? spentCents / amount : 0 };
}

// ------------------------------ المهام ------------------------------
export function tasksDue(tasks, day) {
  return (tasks || [])
    .filter(t => t.dueDate === day && t.status !== 'ملغى')
    .sort((a, b) => {
      const ca = a.status === 'مكتمل' ? 1 : 0, cb = b.status === 'مكتمل' ? 1 : 0;
      if (ca !== cb) return ca - cb;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.id - b.id;
    });
}

export function overdueTasks(tasks, todayE) {
  return (tasks || [])
    .filter(t => t.status !== 'مكتمل' && t.status !== 'ملغى' && t.dueDate < todayE)
    .sort((a, b) => a.dueDate - b.dueDate || a.priority - b.priority || a.id - b.id);
}

export function taskStats(tasks, from, to) {
  const list = (tasks || []).filter(t => t.status !== 'ملغى' && t.dueDate >= from && t.dueDate <= to);
  const done = list.filter(t => t.status === 'مكتمل').length;
  return { total: list.length, done, pending: list.length - done };
}

export function averageProgress(goals) {
  if (!goals || goals.length === 0) return 0;
  return clamp(Math.floor(goals.reduce((s, g) => s + (g.progress || 0), 0) / goals.length), 0, 100);
}

// ------------------------------ العادات ------------------------------
export function activeHabits(habits) {
  return (habits || []).filter(h => h.isActive).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
}

export function habitDoneDates(logs, habitId) {
  const set = new Set();
  for (const l of logs || []) if (l.habitId === habitId && l.completed) set.add(l.date);
  return set;
}

/** سلسلة الإنجاز المتتالية المنتهية اليوم أو أمس */
export function habitStreak(doneDates, todayE) {
  let day = doneDates.has(todayE) ? todayE : todayE - 1;
  let streak = 0;
  while (doneDates.has(day)) {
    streak++;
    day--;
  }
  return streak;
}

/** (المنجز، الممكن) للعادات النشطة خلال فترة */
export function habitStats(habits, logs, from, to) {
  if (to < from) return { done: 0, possible: 0 };
  const active = activeHabits(habits);
  const ids = new Set(active.map(h => h.id));
  const seen = new Set();
  for (const l of logs || []) {
    if (l.completed && ids.has(l.habitId) && l.date >= from && l.date <= to) seen.add(`${l.habitId}:${l.date}`);
  }
  return { done: seen.size, possible: active.length * (to - from + 1) };
}

export function habitDoneOn(habits, logs, day) {
  const active = activeHabits(habits);
  const done = new Set((logs || []).filter(l => l.date === day && l.completed).map(l => l.habitId));
  return { done: active.filter(h => done.has(h.id)).length, total: active.length };
}

// ------------------------------ الديون ------------------------------
/** يحسب حالة الدين: المدفوع، المتبقي، الحالة، متأخر، مستحق قريبًا. البيانات المالية لا تُحتسب مرتين. */
export function debtStats(debt, payments, todayE, alertDays = 3) {
  let paid = 0;
  for (const p of payments || []) if (p.debtId === debt.id) paid += p.amount;
  const remaining = Math.max(0, debt.originalAmount - paid);
  let status;
  if (remaining <= 0) status = 'مسدد بالكامل';
  else if (debt.dueDate != null && debt.dueDate < todayE) status = 'متأخر';
  else if (paid > 0) status = 'مسدد جزئيًا';
  else status = 'مفتوح';
  const overdue = remaining > 0 && debt.dueDate != null && debt.dueDate < todayE;
  const dueSoon = remaining > 0 && debt.dueDate != null && debt.dueDate >= todayE && debt.dueDate <= todayE + alertDays;
  const ratio = debt.originalAmount > 0 ? clamp(paid / debt.originalAmount, 0, 1) : 0;
  return { debt, paid, remaining, status, overdue, dueSoon, ratio };
}

export function debtStatsAll(debts, payments, todayE, alertDays = 3) {
  return (debts || []).map(d => debtStats(d, payments, todayE, alertDays));
}

export function debtSummary(statsList) {
  let onMe = 0, forMe = 0, overdueCount = 0, dueSoonCount = 0;
  for (const s of statsList || []) {
    if (s.remaining <= 0) continue;
    if (s.debt.direction === 'عليّ') onMe += s.remaining;
    else forMe += s.remaining;
    if (s.overdue) overdueCount++;
    if (s.dueSoon) dueSoonCount++;
  }
  return { onMe, forMe, overdueCount, dueSoonCount };
}

// ------------------------------ الطوارئ ------------------------------
export function isEmergencyActive(e) {
  return e.status === 'مفتوح' || e.status === 'يحتاج إعادة جدولة';
}
export function isEmergencyOverdue(e, todayE) {
  return isEmergencyActive(e) && e.dueDate < todayE;
}
/** إحصاء الطوارئ غير الملغاة خلال فترة (حسب تاريخ الاستحقاق) */
export function emergencyPeriodStats(emergencies, from, to) {
  const list = (emergencies || []).filter(e => e.status !== 'ملغى' && e.dueDate >= from && e.dueDate <= to);
  return { count: list.length, minutes: list.reduce((s, e) => s + (e.expectedDurationMin || 0), 0), list };
}
/** نظرة عامة على كل الطوارئ */
export function emergencyOverview(emergencies, todayE) {
  let open = 0, done = 0, needs = 0, overdue = 0, cancelled = 0, minutes = 0;
  for (const e of emergencies || []) {
    if (e.status === 'مفتوح') open++;
    else if (e.status === 'منجز') done++;
    else if (e.status === 'يحتاج إعادة جدولة') needs++;
    else if (e.status === 'ملغى') cancelled++;
    if (e.status !== 'ملغى') minutes += e.expectedDurationMin || 0;
    if (isEmergencyOverdue(e, todayE)) overdue++;
  }
  return { open, done, needs, overdue, cancelled, minutes, active: open + needs };
}

/** خيارات نقل الطوارئ (نفس منطق تطبيق أندرويد): تعيد التاريخ والوقت لكل خيار */
export function emergencyRescheduleOptions(todayE, nowMin, safetyValve) {
  const flexibleDay = nowMin < 20 * 60 + 30 ? todayE : todayE + 1;
  return {
    flex: { day: flexibleDay, time: 20 * 60 + 30, label: 'النافذة المرنة (30 دقيقة)' },
    thu: { day: Dates.safetyValveSlot('مساء الخميس', todayE, nowMin).day, time: 21 * 60, label: 'صمام الأمان الأسبوعي: مساء الخميس' },
    fri: { day: Dates.safetyValveSlot('ساعتان من عطلة الجمعة', todayE, nowMin).day, time: 10 * 60, label: 'صمام الأمان الأسبوعي: ساعتان من عطلة الجمعة' },
    preferred: safetyValve || 'مساء الخميس'
  };
}

// ------------------------------ المحل ------------------------------
export function operationTotals(unitPrice, unitCost, quantity, additionalCost) {
  const totalAmount = unitPrice * quantity;
  const totalCost = unitCost * quantity + additionalCost;
  return { totalAmount, totalCost, profit: totalAmount - totalCost };
}

export function shopPeriodTotals(operations, from, to) {
  let revenue = 0, cost = 0, profit = 0, count = 0;
  for (const op of operations || []) {
    if (op.date >= from && op.date <= to) {
      revenue += op.totalAmount || 0;
      cost += op.totalCost || 0;
      profit += op.profit || 0;
      count++;
    }
  }
  return { revenue, cost, profit, count };
}

export function lowStock(products) {
  return (products || []).filter(p => p.isActive && p.stockQty <= p.minStock);
}

export function inventoryValue(products) {
  return (products || []).filter(p => p.isActive).reduce((s, p) => s + p.stockQty * p.costPrice, 0);
}

// ------------------------------ تصدير مساعدات مشتركة ------------------------------
export { Money, Dates, clamp, fractionText, fromEpochDay, toEpochDay, daysInMonth };
