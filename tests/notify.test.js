import test from 'node:test';
import assert from 'node:assert/strict';
import { dueReminders } from '../js/notify.js';

const base = {
  tasks: [
    { id: 1, title: 'مهمة اليوم', dueDate: 100, status: 'لم يبدأ' },
    { id: 2, title: 'مهمة متأخرة', dueDate: 90, status: 'قيد التنفيذ' },
    { id: 3, title: 'مكتملة', dueDate: 100, status: 'مكتمل' }
  ],
  emergencies: [
    { id: 1, title: 'عطل', dueDate: 100, status: 'مفتوح' },
    { id: 2, title: 'منجز', dueDate: 100, status: 'منجز' }
  ],
  debts: [{ id: 1, personName: 'أحمد', originalAmount: 100000, dueDate: 101, archived: false }],
  debtPayments: [],
  settings: { debtAlertDays: 3 }
};

test('تذكيرات اليوم تُجمع حسب النوع', () => {
  const items = dueReminders(base, 100);
  assert.deepEqual(items.map(i => i.tag), ['tasks-today', 'tasks-late', 'emergencies', 'debts']);
  assert.match(items[0].body, /مهمة اليوم/);
  assert.doesNotMatch(items[1].body, /مكتملة/);
  assert.match(items[3].body, /أحمد/);
});

test('لا تذكيرات عندما لا يوجد شيء مستحق', () => {
  const quiet = {
    tasks: [{ id: 1, title: 'بعيدة', dueDate: 200, status: 'لم يبدأ' }],
    emergencies: [],
    debts: [],
    debtPayments: [],
    settings: { debtAlertDays: 3 }
  };
  assert.deepEqual(dueReminders(quiet, 100), []);
});
