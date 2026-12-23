import test from 'node:test';
import assert from 'node:assert/strict';
import {
  txSum, rangeSums, expensesByCategory, incomeByType, budgetState, debtStats, debtSummary,
  habitStreak, habitStats, habitDoneOn, operationTotals, shopPeriodTotals, lowStock,
  inventoryValue, taskStats, weekStartOf, monthRange, yearRange, shiftYm, parseYm
} from '../js/calc.js';
import { parseISODate, toEpochDay } from '../js/core.js';

const TX = [
  { id: 1, kind: 'دخل', amount: 100000, date: 10, scope: 'المحل', category: 'بيع' },
  { id: 2, kind: 'دخل', amount: 50000, date: 11, scope: 'شخصي', category: 'راتب' },
  { id: 3, kind: 'مصروف', amount: 30000, date: 12, scope: 'المحل', category: 'قطع غيار' },
  { id: 4, kind: 'مصروف', amount: 20000, date: 12, scope: 'شخصي', category: 'الطعام' },
  { id: 5, kind: 'مصروف', amount: 10000, date: 20, scope: 'شخصي', category: 'الطعام' }
];

test('جمع المعاملات وتلخيص الفترات', () => {
  assert.equal(txSum(TX, 'دخل', 10, 11), 150000);
  assert.equal(txSum(TX, 'مصروف', 12, 12), 50000);
  assert.equal(txSum(TX, 'مصروف', 12, 12, 'شخصي'), 20000);
  const s = rangeSums(TX, 10, 12);
  assert.equal(s.incTotal, 150000);
  assert.equal(s.expTotal, 50000);
  assert.equal(s.netTotal, 100000);
  assert.equal(s.netP, 30000);
  assert.equal(s.netS, 70000);
});

test('تجميع المصروف حسب التصنيف والدخل حسب النوع', () => {
  const cats = expensesByCategory(TX, 10, 20);
  assert.equal(cats.find(c => c.name === 'الطعام').amount, 30000);
  assert.equal(cats.find(c => c.name === 'قطع غيار').amount, 30000);
  assert.equal(cats.length, 2);
  assert.equal(cats[0].amount >= cats[1].amount, true);

  const inc = incomeByType(TX, 0, 999);
  assert.equal(inc[0].name, 'بيع');
  assert.equal(inc[0].amount, 100000);
});

test('الميزانية: النسبة والتنبيه', () => {
  const settings = { budgetEnabled: true, budgetAmountCents: 100000, budgetAlertPercent: 80 };
  const b1 = budgetState(40000, settings);
  assert.equal(b1.pct, 40);
  assert.equal(b1.reached, false);
  const b2 = budgetState(85000, settings);
  assert.equal(b2.pct, 85);
  assert.equal(b2.reached, true);
  const b3 = budgetState(85000, { budgetEnabled: false, budgetAmountCents: 0, budgetAlertPercent: 80 });
  assert.equal(b3.enabled, false);
  assert.equal(b3.reached, false);
});

test('الديون: الحالة والمتبقي والتأخر والاستحقاق القريب', () => {
  const debt = { id: 1, direction: 'عليّ', originalAmount: 100000, dueDate: 100 };
  const partial = debtStats(debt, [{ debtId: 1, amount: 40000 }], 100, 3);
  assert.equal(partial.paid, 40000);
  assert.equal(partial.remaining, 60000);
  assert.equal(partial.status, 'مسدد جزئيًا');
  assert.equal(partial.overdue, false);
  assert.equal(partial.ratio, 0.4);

  const overdue = debtStats(debt, [{ debtId: 1, amount: 40000 }], 110, 3);
  assert.equal(overdue.status, 'متأخر');
  assert.equal(overdue.overdue, true);

  const paid = debtStats(debt, [{ debtId: 1, amount: 100000 }], 110, 3);
  assert.equal(paid.remaining, 0);
  assert.equal(paid.status, 'مسدد بالكامل');

  const soon = debtStats({ ...debt, dueDate: 102 }, [], 100, 3);
  assert.equal(soon.dueSoon, true);

  const sum = debtSummary([
    partial,
    debtStats({ id: 2, direction: 'لي', originalAmount: 50000, dueDate: null }, [], 100, 3)
  ]);
  assert.equal(sum.onMe, 60000);
  assert.equal(sum.forMe, 50000);
});

test('العادات: السلسلة المتتالية والإحصاءات', () => {
  assert.equal(habitStreak(new Set([100, 99, 98]), 100), 3);
  assert.equal(habitStreak(new Set([100, 99, 98]), 101), 3);
  assert.equal(habitStreak(new Set([99]), 100), 1);
  assert.equal(habitStreak(new Set(), 100), 0);

  const habits = [{ id: 1, isActive: true }, { id: 2, isActive: true }, { id: 3, isActive: false }];
  const logs = [
    { habitId: 1, date: 10, completed: true },
    { habitId: 2, date: 10, completed: true },
    { habitId: 1, date: 11, completed: true },
    { habitId: 2, date: 11, completed: false },
    { habitId: 3, date: 10, completed: true }
  ];
  const st = habitStats(habits, logs, 10, 11);
  assert.equal(st.done, 3);
  assert.equal(st.possible, 4);
  const on = habitDoneOn(habits, logs, 10);
  assert.equal(on.done, 2);
  assert.equal(on.total, 2);
});

test('المحل: حسابات العملية والمخزون', () => {
  const t = operationTotals(10000, 6000, 2, 500);
  assert.equal(t.totalAmount, 20000);
  assert.equal(t.totalCost, 12500);
  assert.equal(t.profit, 7500);

  const ops = [
    { date: 10, totalAmount: 20000, totalCost: 12500, profit: 7500 },
    { date: 12, totalAmount: 5000, totalCost: 2000, profit: 3000 },
    { date: 30, totalAmount: 9999, totalCost: 1, profit: 9998 }
  ];
  const s = shopPeriodTotals(ops, 10, 12);
  assert.equal(s.revenue, 25000);
  assert.equal(s.cost, 14500);
  assert.equal(s.profit, 10500);
  assert.equal(s.count, 2);

  const products = [
    { id: 1, name: 'أ', isActive: true, stockQty: 1, minStock: 2, costPrice: 50000 },
    { id: 2, name: 'ب', isActive: true, stockQty: 9, minStock: 2, costPrice: 10000 },
    { id: 3, name: 'ج', isActive: false, stockQty: 0, minStock: 2, costPrice: 7000 }
  ];
  assert.equal(lowStock(products).length, 1);
  assert.equal(lowStock(products)[0].id, 1);
  assert.equal(inventoryValue(products), 1 * 50000 + 9 * 10000);
});

test('المهام: إحصاء الفترة', () => {
  const tasks = [
    { dueDate: 10, status: 'مكتمل' },
    { dueDate: 11, status: 'لم يبدأ' },
    { dueDate: 12, status: 'ملغى' },
    { dueDate: 30, status: 'لم يبدأ' }
  ];
  const s = taskStats(tasks, 10, 12);
  assert.equal(s.total, 2);
  assert.equal(s.done, 1);
  assert.equal(s.pending, 1);
});

test('نطاقات الأسبوع والشهر والسنة', () => {
  const wed = parseISODate('2027-01-06');
  assert.equal(weekStartOf(wed), parseISODate('2027-01-02'));
  assert.deepEqual(monthRange(2027, 2), [toEpochDay(2027, 2, 1), toEpochDay(2027, 2, 28)]);
  assert.deepEqual(yearRange(2027), [toEpochDay(2027, 1, 1), toEpochDay(2027, 12, 31)]);
  assert.equal(shiftYm('2027-01', -1), '2026-12');
  assert.equal(shiftYm('2027-12', 1), '2028-01');
  assert.deepEqual(parseYm('2027-05'), { year: 2027, month: 5 });
  assert.equal(parseYm('2027-13'), null);
});
