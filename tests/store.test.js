import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../js/store.js';
import { parseISODate } from '../js/core.js';

function memStorage() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    clear: () => m.clear(),
    key: i => [...m.keys()][i] ?? null,
    get length() { return m.size; }
  };
}

const fixedNow = Date.UTC(2027, 0, 5, 9, 0, 0);
const newStore = storage => createStore({ storage: storage || memStorage(), now: () => fixedNow });

test('التهيئة الأولية من الخطة الأصلية', () => {
  const s = newStore();
  assert.equal(s.state.goals.length, 40);      // 4 سنوية + 36 شهرية
  assert.equal(s.state.tasks.length, 30);
  assert.equal(s.state.schedule.length, 28);   // 7 أيام × 4 فترات
  assert.equal(s.state.habits.length, 5);
  assert.equal(s.state.categories.length, 15);
  assert.equal(s.state.transactions.length, 0); // لا بيانات مالية وهمية
  assert.equal(s.state.settings.safetyValve, 'مساء الخميس');
  assert.ok(s.state.tasks.every(t => t.status === 'لم يبدأ' && t.progress === 0));
});

test('المهام: إضافة، تحقق، تأجيل بسبب إلزامي، وإكمال', () => {
  const s = newStore();
  assert.equal(s.saveTask({ title: '  ', dueDate: '2027-02-10' }).ok, false);
  const res = s.saveTask({ title: 'مهمة اختبار', dueDate: '2027-02-10', priority: 1 });
  assert.equal(res.ok, true);
  assert.equal(s.state.tasks.length, 31);
  const task = s.state.tasks.find(t => t.id === res.id);
  assert.equal(task.dueDate, parseISODate('2027-02-10'));
  assert.equal(task.isOriginal, false);

  assert.equal(s.postponeTask(res.id, '2027-02-12', '').ok, false);
  assert.equal(s.postponeTask(res.id, '2027-02-12', 'ظرف عائلي').ok, true);
  assert.equal(s.state.tasks.find(t => t.id === res.id).dueDate, parseISODate('2027-02-12'));
  assert.equal(s.state.postponeLogs.length, 1);
  assert.equal(s.state.postponeLogs[0].reason, 'ظرف عائلي');

  assert.equal(s.toggleTask(res.id).completed, true);
  assert.equal(s.state.tasks.find(t => t.id === res.id).status, 'مكتمل');
  assert.equal(s.toggleTask(res.id).completed, false);
  assert.equal(s.state.tasks.find(t => t.id === res.id).status, 'لم يبدأ');
});

test('المال: حفظ الأرقام العربية والتحقق والحذف', () => {
  const s = newStore();
  const res = s.saveTransaction({ kind: 'دخل', amount: '١٢٥٠٫٥٠', category: 'بيع', scope: 'المحل', date: '2027-01-10' });
  assert.equal(res.ok, true);
  const tx = s.state.transactions.find(t => t.id === res.id);
  assert.equal(tx.amount, 125050);
  assert.equal(tx.scope, 'المحل');

  assert.equal(s.saveTransaction({ kind: 'مصروف', amount: 'abc', category: 'الطعام', date: '2027-01-10' }).ok, false);
  assert.equal(s.saveTransaction({ kind: 'مصروف', amount: '10', category: '', date: '2027-01-10' }).ok, false);
  assert.equal(s.deleteTransaction(res.id).ok, true);
  assert.equal(s.state.transactions.length, 0);
});

test('الديون: دفعات، معاملة مرتبطة واحدة، أرشفة عند السداد، وحماية المبلغ', () => {
  const s = newStore();
  const debtRes = s.saveDebt({ personName: 'أحمد', direction: 'عليّ', debtType: 'قرض شخصي', originalAmount: '1000', dateRegistered: '2027-01-01' });
  assert.equal(debtRes.ok, true);
  const debtId = debtRes.id;

  const pay1 = s.addDebtPayment(debtId, { amount: '300', date: '2027-01-10', createLinkedTx: true });
  assert.equal(pay1.ok, true);
  assert.equal(s.state.transactions.filter(t => t.linkedPaymentId != null).length, 1);
  assert.equal(s.state.debts.find(d => d.id === debtId).archived, false);

  const linkedTx = s.state.transactions.find(t => t.linkedPaymentId === pay1.id);
  assert.ok(linkedTx);
  assert.equal(linkedTx.amount, 30000);
  assert.equal(linkedTx.kind, 'مصروف');

  // تعديل المعاملة المرتبطة لا يغيّر المبلغ أبدًا
  assert.equal(s.saveTransaction({ id: linkedTx.id, amount: '9999', category: linkedTx.category, note: 'تعديل' }).ok, true);
  assert.equal(s.state.transactions.find(t => t.id === linkedTx.id).amount, 30000);
  assert.equal(s.deleteTransaction(linkedTx.id).ok, false);

  const pay2 = s.addDebtPayment(debtId, { amount: '700', date: '2027-01-11', createLinkedTx: false });
  assert.equal(pay2.ok, true);
  assert.equal(pay2.archived, true);
  assert.equal(s.state.debts.find(d => d.id === debtId).archived, true);
  assert.equal(s.state.debtPayments.length, 2);

  // لا يمكن تخفيض المبلغ الأصلي تحت المسدد
  assert.equal(s.saveDebt({ id: debtId, personName: 'أحمد', originalAmount: '500' }).ok, false);
  // ولا حذف دين له دفعات
  assert.equal(s.deleteDebt(debtId).ok, false);
});

test('المحل: خصم المخزون ومنع البيع الزائد وإرجاع الكمية', () => {
  const s = newStore();
  const prod = s.saveProduct({ name: 'شاحن', category: 'إكسسوارات', costPrice: '500', salePrice: '800', stockQty: 5, minStock: 2 });
  assert.equal(prod.ok, true);

  const op = s.saveShopOperation({ type: 'بيع', itemName: 'شاحن', productId: prod.id, quantity: 2, unitPrice: '800', additionalCost: '0' });
  assert.equal(op.ok, true);
  const saved = s.state.shopOperations[0];
  assert.equal(saved.totalAmount, 160000);
  assert.equal(saved.totalCost, 100000);
  assert.equal(saved.profit, 60000);
  assert.equal(s.state.products.find(p => p.id === prod.id).stockQty, 3);

  assert.equal(s.saveShopOperation({ type: 'بيع', itemName: 'شاحن', productId: prod.id, quantity: 10, unitPrice: '800' }).ok, false);
  assert.equal(s.state.products.find(p => p.id === prod.id).stockQty, 3);

  assert.equal(s.deleteShopOperation(op.id).ok, true);
  assert.equal(s.state.products.find(p => p.id === prod.id).stockQty, 5);
});

test('العادات: تسجيل وإلغاء', () => {
  const s = newStore();
  const h = s.state.habits[0];
  assert.equal(s.toggleHabit(h.id, 19700).completed, true);
  assert.equal(s.state.habitLogs.length, 1);
  assert.equal(s.toggleHabit(h.id, 19700).completed, false);
  assert.equal(s.state.habitLogs.filter(l => l.completed).length, 0);
});

test('التصنيفات: إعادة التسمية تُحدّث المعاملات، والأرشفة تحفظها', () => {
  const s = newStore();
  const cat = s.state.categories.find(c => c.name === 'اللحوم');
  const tx = s.saveTransaction({ kind: 'مصروف', amount: '100', category: 'اللحوم', date: '2027-01-12' });
  assert.equal(tx.ok, true);
  assert.equal(s.saveCategory({ id: cat.id, name: 'لحوم ودواجن' }).ok, true);
  assert.equal(s.state.transactions.find(t => t.id === tx.id).category, 'لحوم ودواجن');
  assert.equal(s.setCategoryArchived(cat.id, true).ok, false); // افتراضي
});

test('الميزانية والإعدادات', () => {
  const s = newStore();
  assert.equal(s.setBudget(true, 500000, 80).ok, true);
  assert.equal(s.state.settings.budgetEnabled, true);
  assert.equal(s.setBudget(true, 0, 80).ok, false);
  assert.equal(s.setTheme('dark').ok, true);
  assert.equal(s.state.settings.themeMode, 'dark');
  assert.equal(s.setSafetyValve('ساعتان من عطلة الجمعة').ok, true);
  assert.equal(s.setDebtAlertDays('5').ok, true);
  assert.equal(s.state.settings.debtAlertDays, 5);
});

test('النسخ الاحتياطي: تصدير، إعادة تعيين، استيراد، ورفض الملفات غير الصالحة', () => {
  const s = newStore();
  s.saveTask({ title: 'مهمة قبل النسخ', dueDate: '2027-03-01' });
  const before = s.state.tasks.length;
  const json = s.exportJson();
  const obj = JSON.parse(json);
  assert.equal(obj.app, 'mazkirati2027');
  assert.equal(obj.format, 1);

  s.resetToSeed();
  assert.equal(s.state.tasks.length, 30);

  const imp = s.importJson(json);
  assert.equal(imp.ok, true);
  assert.equal(s.state.tasks.length, before);
  assert.ok(s.state.tasks.some(t => t.title === 'مهمة قبل النسخ'));

  assert.equal(s.importJson('ليس JSON').ok, false);
  assert.equal(s.importJson('{"goals":[]}').ok, false);
});

test('استمرار البيانات بين الجلسات (نفس التخزين)', () => {
  const storage = memStorage();
  const a = createStore({ storage, now: () => fixedNow });
  a.saveTask({ title: 'محفوظة', dueDate: '2027-03-01' });
  const b = createStore({ storage, now: () => fixedNow });
  assert.ok(b.state.tasks.some(t => t.title === 'محفوظة'));
});

test('المراجعة اليومية وملاحظة الشهر', () => {
  const s = newStore();
  assert.equal(s.saveReview({ win: 'أنجزت الجرد' }, '2027-01-05').ok, true);
  assert.equal(s.state.reviews.length, 1);
  assert.equal(s.state.reviews[0].win, 'أنجزت الجرد');
  assert.equal(s.saveMonthNote(2027, 1, 'ملاحظة', 'تحدٍ').ok, true);
  assert.equal(s.state.monthNotes.length, 1);
  assert.equal(s.saveMonthNote(2027, 13, 'x', 'y').ok, false);
});

test('الجدول الأسبوعي: تعديل وإضافة وحذف مع التحقق', () => {
  const s = newStore();
  const item = s.state.schedule[0];
  assert.equal(s.saveScheduleItem({ id: item.id, dayIndex: item.dayIndex, period: item.period, title: 'بند معدل', startMin: 480, endMin: 600 }).ok, true);
  const edited = s.state.schedule.find(x => x.id === item.id);
  assert.equal(edited.title, 'بند معدل');
  assert.equal(edited.isCustom, true);

  const added = s.saveScheduleItem({ dayIndex: 2, period: 'مساء', title: 'جلسة لغة', startMin: 1230, endMin: 1290 });
  assert.equal(added.ok, true);
  assert.equal(s.state.schedule.length, 29);

  assert.equal(s.saveScheduleItem({ dayIndex: 2, period: 'مساء', title: 'خطأ', startMin: 600, endMin: 500 }).ok, false);
  assert.equal(s.saveScheduleItem({ dayIndex: 9, period: 'مساء', title: 'خطأ', startMin: 500, endMin: 600 }).ok, false);
  assert.equal(s.saveScheduleItem({ dayIndex: 2, period: 'مساء', title: '', startMin: 500, endMin: 600 }).ok, false);

  assert.equal(s.deleteScheduleItem(added.id).ok, true);
  assert.equal(s.state.schedule.length, 28);
});

test('إعدادات العرض: الأرقام والهجري والإشعارات', () => {
  const s = newStore();
  assert.equal(s.state.settings.numeralStyle, 'latin');
  assert.equal(s.setNumeralStyle('arabic').ok, true);
  assert.equal(s.state.settings.numeralStyle, 'arabic');
  assert.equal(s.setNumeralStyle('roman').ok, false);
  assert.equal(s.setHijriEnabled(false).ok, true);
  assert.equal(s.state.settings.hijriEnabled, false);
  assert.equal(s.setNotifications(true).ok, true);
  assert.equal(s.state.settings.notificationsEnabled, true);
  assert.equal(s.setNotifyTime('19:00').ok, false);
  assert.equal(s.setNotifyTime(1140).ok, true);
  assert.equal(s.state.settings.notifyTimeMin, 1140);
});

test('المهام: الاستحقاق لا يسبق البداية', () => {
  const s = newStore();
  assert.equal(s.saveTask({ title: 'خطأ', startDate: '2027-05-10', dueDate: '2027-05-01' }).ok, false);
  assert.equal(s.saveTask({ title: 'صحيح', startDate: '2027-05-01', dueDate: '2027-05-10' }).ok, true);
});
