import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, normalizeState } from '../js/store.js';
import { Dates, parseHM, toEpochDay, DAYS_AR } from '../js/core.js';
import { dueTimedReminders, dueReminders } from '../js/notify.js';
import { lowStock } from '../js/calc.js';
import {
  encryptString, decryptString, encryptBackup, decryptBackup, isEncryptedEnvelope,
  syncToken, encryptForSync, decryptFromSync, bytesToB64, b64ToBytes
} from '../js/crypto.js';
import {
  createPinRecord, verifyPinRecord, validPinFormat, writePinRecord, readPinRecord,
  shouldShowLock, markSessionUnlocked, clearSessionUnlocked, pinEnabled
} from '../js/lock.js';
import { saveAutoBackup, listAutoBackups, readAutoBackup, autoBackupKey } from '../js/backup.js';
import { buildPrintDocument, PRINT_EXTRA_CSS } from '../js/print.js';
import { normalizeSyncConfig, validSyncConfig, pushToCloud, pullFromCloud } from '../js/sync.js';
import { createSyncServer } from '../sync-server/server.mjs';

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

// ------------------------------ المهام: الوقت والتذكير ------------------------------
test('المهام: حفظ وقت التنفيذ وتذكير المهمة مع التحقق من المدى', () => {
  const s = newStore();
  const res = s.saveTask({
    title: 'مكالمة مهمة', dueDate: '2027-02-10', dueTime: '09:30',
    reminderEnabled: true, reminderMinutes: 25
  });
  assert.equal(res.ok, true);
  let task = s.state.tasks.find(t => t.id === res.id);
  assert.equal(task.dueTime, parseHM('09:30'));
  assert.equal(task.reminderEnabled, true);
  assert.equal(task.reminderMinutes, 25);

  // قيمة مهلة أكبر من الحد تُقصّ إلى 240
  assert.equal(s.saveTask({
    id: res.id, title: 'مكالمة مهمة', dueDate: '2027-02-10', dueTime: '10:00',
    reminderEnabled: true, reminderMinutes: 900
  }).ok, true);
  task = s.state.tasks.find(t => t.id === res.id);
  assert.equal(task.reminderMinutes, 240);
  assert.equal(task.dueTime, 600);

  // وقت فارغ = بدون وقت
  assert.equal(s.saveTask({ id: res.id, title: 'مكالمة مهمة', dueDate: '2027-02-10', dueTime: '' }).ok, true);
  task = s.state.tasks.find(t => t.id === res.id);
  assert.equal(task.dueTime, null);
  assert.equal(task.reminderEnabled, false);
});

test('الإعدادات: خيارات التذكير والنسخ التلقائي تُحفظ وتُستورد', () => {
  const s = newStore();
  assert.equal(s.state.settings.notifyTaskItems, true);
  assert.equal(s.state.settings.notifyLowStock, true);
  assert.equal(s.setNotifyOptions({ notifyLowStock: false, autoBackupEnabled: false, bogus: 1 }).ok, true);
  assert.equal(s.state.settings.notifyLowStock, false);
  assert.equal(s.state.settings.autoBackupEnabled, false);
  const json = s.exportJson();
  const s2 = newStore();
  assert.equal(s2.importJson(json).ok, true);
  assert.equal(s2.state.settings.notifyLowStock, false);
  assert.equal(s2.state.settings.autoBackupEnabled, false);
  assert.equal(s2.state.settings.notifyTaskItems, true);
});

// ------------------------------ ربط الجدول بالأهداف والمهام ------------------------------
test('الجدول: ربط البند بهدف وإنشاء مهمة تلقائية لليوم وتحديثها وإزالتها', () => {
  const s = newStore();
  const todayE = Dates.todayEpoch();
  const dayIdx = Dates.dayIndex(todayE);
  const goal = s.state.goals[0];

  assert.equal(s.saveScheduleItem({ dayIndex: dayIdx, period: 'دوام', title: 'خطأ هدف', startMin: 500, endMin: 560, goalId: 999999 }).ok, false);

  const added = s.saveScheduleItem({
    dayIndex: dayIdx, period: 'دوام', title: 'متابعة العملاء', startMin: 600, endMin: 660,
    goalId: goal.id, autoTask: true, remindEnabled: true, remindBeforeMin: 15
  });
  assert.equal(added.ok, true);
  let item = s.state.schedule.find(x => x.id === added.id);
  assert.equal(item.goalId, goal.id);
  assert.equal(item.autoTask, true);
  assert.equal(item.remindEnabled, true);
  assert.equal(item.remindBeforeMin, 15);

  const key = `schedule:${added.id}:${todayE}`;
  let autos = s.state.tasks.filter(t => t.autoSource === key);
  assert.equal(autos.length, 1);
  assert.equal(autos[0].title, 'متابعة العملاء');
  assert.equal(autos[0].dueDate, todayE);
  assert.equal(autos[0].dueTime, 600);
  assert.equal(autos[0].goalId, goal.id);
  assert.equal(autos[0].reminderEnabled, true);
  assert.equal(autos[0].reminderMinutes, 15);
  assert.equal(autos[0].source, 'schedule');

  // إعادة المزامنة دون تغيير لا تنشئ مهمة ثانية
  assert.equal(s.syncScheduleTasks(todayE).changed, 0);
  assert.equal(s.state.tasks.filter(t => t.autoSource === key).length, 1);

  // تعديل البند يحدّث المهمة التلقائية
  assert.equal(s.saveScheduleItem({
    id: added.id, dayIndex: dayIdx, period: 'دوام', title: 'متابعة العملاء الجدد', description: 'قائمة الزبائن',
    startMin: 615, endMin: 675, goalId: goal.id, autoTask: true, remindEnabled: false, remindBeforeMin: 5
  }).ok, true);
  autos = s.state.tasks.filter(t => t.autoSource === key);
  assert.equal(autos.length, 1);
  assert.equal(autos[0].title, 'متابعة العملاء الجدد');
  assert.equal(autos[0].dueTime, 615);
  assert.equal(autos[0].reminderEnabled, false);
  assert.equal(autos[0].goalId, goal.id);

  // إعادة جدولة المهمة التلقائية ليدويا ثم مزامنة: تُعاد إلى يوم اليوم ما لم تكن مكتملة
  const autoId = autos[0].id;
  s.state.tasks = s.state.tasks.map(t => t.id === autoId ? { ...t, dueDate: todayE + 1 } : t);
  s.syncScheduleTasks(todayE);
  assert.equal(s.state.tasks.find(t => t.id === autoId).dueDate, todayE);

  // إيقاف البند يزيل المهمة غير المكتملة
  assert.equal(s.setScheduleActive(added.id, false).ok, true);
  assert.equal(s.state.tasks.filter(t => t.autoSource === key).length, 0);

  // إعادة التنشيط تنشئها من جديد، وإكمالها ثم حذف البند يبقيها سجلًا مكتملًا
  assert.equal(s.setScheduleActive(added.id, true).ok, true);
  const newAuto = s.state.tasks.find(t => t.autoSource === key);
  assert.ok(newAuto);
  s.toggleTask(newAuto.id);
  assert.equal(s.deleteScheduleItem(added.id).ok, true);
  assert.equal(s.state.schedule.some(x => x.id === added.id), false);
  const kept = s.state.tasks.find(t => t.autoSource === key);
  assert.ok(kept);
  assert.equal(kept.status, 'مكتمل');
});

test('الجدول: حذف الهدف يفصل البنود والمهام دون حذفها', () => {
  const s = newStore();
  const todayE = Dates.todayEpoch();
  const dayIdx = Dates.dayIndex(todayE);
  const goal = s.state.goals[0];
  const added = s.saveScheduleItem({
    dayIndex: dayIdx, period: 'مساء', title: 'قراءة', startMin: 1230, endMin: 1260,
    goalId: goal.id, autoTask: true
  });
  assert.equal(added.ok, true);
  const goalId = goal.id;
  assert.equal(s.deleteGoal(goalId).ok, true);
  assert.equal(s.state.goals.some(g => g.id === goalId), false);
  const item = s.state.schedule.find(x => x.id === added.id);
  assert.equal(item.goalId, null);
  assert.equal(item.autoTask, true);
  const auto = s.state.tasks.find(t => t.autoSource === `schedule:${added.id}:${todayE}`);
  assert.ok(auto);
  assert.equal(auto.goalId, null);
});

// ------------------------------ المخزون والباركود ------------------------------
test('المحزون: حفظ الباركود وتمريره في التصدير والاستيراد', () => {
  const s = newStore();
  const res = s.saveProduct({
    name: 'سماعة', category: 'إكسسوارات', barcode: ' 6130001112223 ', costPrice: '700', salePrice: '1200',
    stockQty: 1, minStock: 2
  });
  assert.equal(res.ok, true);
  const product = s.state.products.find(p => p.id === res.id);
  assert.equal(product.barcode, '6130001112223');
  assert.equal(lowStock(s.state.products).some(p => p.id === res.id), true);

  const json = s.exportJson();
  const s2 = newStore();
  assert.equal(s2.importJson(json).ok, true);
  assert.equal(s2.state.products.find(p => p.id === res.id).barcode, '6130001112223');
});

test('التذكير اليومي يتضمن تنبيه المخزون المنخفض ويمكن إيقافه', () => {
  const state = normalizeState(JSON.parse(JSON.stringify(newStore().state)));
  state.products = [
    { id: 1, name: 'شاحن', category: 'إكسسوارات', stockQty: 1, minStock: 2, isActive: true, costPrice: 100, salePrice: 200, sku: '', notes: '' },
    { id: 2, name: 'غلاف', category: 'إكسسوارات', stockQty: 9, minStock: 2, isActive: true, costPrice: 100, salePrice: 200, sku: '', notes: '' }
  ];
  let items = dueReminders(state, Dates.todayEpoch());
  const low = items.find(i => i.tag === 'low-stock');
  assert.ok(low);
  assert.match(low.title, /1/);
  assert.match(low.body, /شاحن/);
  state.settings.notifyLowStock = false;
  items = dueReminders(state, Dates.todayEpoch());
  assert.equal(items.some(i => i.tag === 'low-stock'), false);
});

// ------------------------------ التذكيرات الموقوتة ------------------------------
test('التذكيرات الموقوتة: بند الجدول والمهمة في وقتهما دون تكرار مهمة الجدول', () => {
  const now = new Date(2027, 0, 9, 9, 52, 0); // 09:52 بالتوقيت المحلي
  const todayE = toEpochDay(2027, 1, 9);
  const dayIdx = Dates.dayIndex(todayE);
  const state = {
    settings: { notifyTaskItems: true, notifyScheduleItems: true },
    schedule: [
      { id: 1, dayIndex: dayIdx, isActive: true, remindEnabled: true, startMin: 600, remindBeforeMin: 10, title: 'اجتماع المبيعات', period: 'دوام' },
      { id: 2, dayIndex: (dayIdx + 1) % 7, isActive: true, remindEnabled: true, startMin: 600, remindBeforeMin: 10, title: 'غد' },
      { id: 3, dayIndex: dayIdx, isActive: false, remindEnabled: true, startMin: 600, remindBeforeMin: 10, title: 'موقوف' },
      { id: 4, dayIndex: dayIdx, isActive: true, remindEnabled: false, startMin: 600, remindBeforeMin: 10, title: 'بدون تذكير' }
    ],
    tasks: [
      { id: 10, title: 'مهمة بوقت', dueDate: todayE, dueTime: 600, status: 'لم يبدأ', reminderEnabled: true, reminderMinutes: 15 },
      { id: 11, title: 'مهمة تلقائية من الجدول', dueDate: todayE, dueTime: 600, status: 'لم يبدأ', reminderEnabled: true, reminderMinutes: 10, autoSource: 'schedule:1:' + todayE },
      { id: 12, title: 'مكتملة', dueDate: todayE, dueTime: 600, status: 'مكتمل', reminderEnabled: true, reminderMinutes: 10 },
      { id: 13, title: 'بدون تذكير', dueDate: todayE, dueTime: 600, status: 'لم يبدأ', reminderEnabled: false, reminderMinutes: 10 }
    ]
  };
  const due = dueTimedReminders(state, now);
  assert.deepEqual(due.map(x => x.key), [`sched:1:${todayE}`, `task:10:${todayE}`]);
  assert.match(due[0].body, /اجتماع المبيعات/);
  assert.match(due[1].body, /مهمة بوقت/);
  // 09:52 = 592 دقيقة: مهمة 10:00 مع تذكير قبل 15 دقيقة → التذكير 09:45 داخل نافذة السماح
  // مهمة 09:35 مع تذكير قبل 15 دقيقة → التذكير 09:20 ونافذته تنتهي 09:35 (خارج النافذة)
  state.tasks[0].dueTime = 575;
  assert.equal(dueTimedReminders(state, now).some(x => x.key === `task:10:${todayE}`), false);
  // مهمة 10:05 → التذكير 09:50 داخل النافذة
  state.tasks[0].dueTime = 605;
  assert.equal(dueTimedReminders(state, now).some(x => x.key === `task:10:${todayE}`), true);

  // إيقاف خيار تذكير المهام يلغي تذكير المهام فقط
  state.settings.notifyTaskItems = false;
  state.tasks[0].dueTime = 600;
  const onlySched = dueTimedReminders(state, now);
  assert.equal(onlySched.some(x => x.kind === 'task'), false);
  assert.equal(onlySched.some(x => x.kind === 'schedule'), true);
});

// ------------------------------ التشفير ------------------------------
test('التشفير: ذهاب وإياب، عبارة مرور خاطئة، ومغلفات المزامنة', async () => {
  assert.deepEqual([...b64ToBytes(bytesToB64(new Uint8Array([0, 1, 254, 255])))], [0, 1, 254, 255]);
  const env = await encryptString('نص عربي سري 123', 'passphrase-strong', { iterations: 1000, aad: 'ctx' });
  assert.equal(isEncryptedEnvelope(env), true);
  assert.equal(JSON.stringify(env).includes('سري'), false);
  assert.equal(await decryptString(env, 'passphrase-strong'), 'نص عربي سري 123');
  await assert.rejects(() => decryptString(env, 'wrong-pass'), /عبارة المرور غير صحيحة/);
  // AAD مختلف يفشل
  await assert.rejects(() => decryptString({ ...env, aad: 'other' }, 'passphrase-strong'), /عبارة المرور غير صحيحة/);

  const backupEnv = await encryptBackup('{"app":"mazkirati2027"}', 'backup-pass');
  assert.equal(isEncryptedEnvelope(JSON.parse(backupEnv)), true);
  assert.equal(JSON.parse(backupEnv).app, 'mazkirati2027');
  assert.equal(await decryptBackup(backupEnv, 'backup-pass'), '{"app":"mazkirati2027"}');
  await assert.rejects(() => decryptBackup('{"app":"x"}', 'backup-pass'), /ليست نسخة مشفّرة/);

  const t1 = await syncToken('sync-id-1', 'sync-pass-123');
  const t2 = await syncToken('sync-id-1', 'sync-pass-123');
  const t3 = await syncToken('sync-id-2', 'sync-pass-123');
  assert.match(t1, /^[a-f0-9]{64}$/);
  assert.equal(t1, t2);
  assert.notEqual(t1, t3);
  const syncEnv = await encryptForSync('{"hello":1}', 'sync-pass-123', 'sync-id-1');
  assert.equal(await decryptFromSync(syncEnv, 'sync-pass-123', 'sync-id-1'), '{"hello":1}');
  await assert.rejects(() => decryptFromSync(syncEnv, 'sync-pass-123', 'sync-id-2'), /رمز مزامنة آخر/);
  await assert.rejects(() => decryptFromSync({ enc: 1 }, 'x', 'sync-id-1'), /غير صالحة/);
});

// ------------------------------ قفل PIN ------------------------------
test('قفل PIN: إنشاء، تحقق، عدم تخزين الرمز الصريح، وإدارة الجلسة', async () => {
  assert.equal(validPinFormat('1234'), true);
  assert.equal(validPinFormat('12345678'), true);
  assert.equal(validPinFormat('123'), false);
  assert.equal(validPinFormat('123456789'), false);
  assert.equal(validPinFormat('12ab'), false);
  await assert.rejects(() => createPinRecord('12'), /4 إلى 8/);

  const storage = memStorage();
  const session = memStorage();
  assert.equal(pinEnabled(storage), false);
  assert.equal(shouldShowLock(storage, session), false);

  const rec = await createPinRecord('482913');
  assert.equal(rec.enabled, true);
  assert.equal(rec.hash.length, 64);
  assert.equal(JSON.stringify(rec).includes('482913'), false);
  assert.equal(await verifyPinRecord(rec, '482913'), true);
  assert.equal(await verifyPinRecord(rec, '482914'), false);
  assert.equal(await verifyPinRecord(rec, '123'), false);
  // ملح مختلف يعطي بصمة مختلفة
  const rec2 = await createPinRecord('482913');
  assert.notEqual(rec.hash, rec2.hash);

  writePinRecord(rec, storage);
  assert.equal(pinEnabled(storage), true);
  assert.equal(readPinRecord(storage).hash, rec.hash);
  assert.equal(shouldShowLock(storage, session), true);
  markSessionUnlocked(session);
  assert.equal(shouldShowLock(storage, session), false);
  clearSessionUnlocked(session);
  assert.equal(shouldShowLock(storage, session), true);
  writePinRecord(null, storage);
  assert.equal(pinEnabled(storage), false);
});

// ------------------------------ النسخ التلقائي ------------------------------
test('النسخ التلقائي: حفظ يومي، حذف الأقدم بعد 3 أيام، وإمكانية الاستيراد', () => {
  const storage = memStorage();
  const s = newStore();
  const days = ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'];
  for (const d of days) {
    s.saveTask({ title: 'مهمة ' + d, dueDate: d });
    const r = saveAutoBackup(storage, s.state, d, fixedNow);
    assert.equal(r.saved, true);
    assert.equal(r.wrote, true);
  }
  const list = listAutoBackups(storage);
  assert.deepEqual(list.map(x => x.day), ['2027-01-04', '2027-01-03', '2027-01-02']);
  assert.equal(storage.getItem(autoBackupKey('2027-01-01')), null);
  // الحفظ نفسه مرة أخرى لا يعيد الكتابة
  const again = saveAutoBackup(storage, s.state, '2027-01-04', fixedNow);
  assert.equal(again.saved, true);
  assert.equal(again.wrote, false);
  // استيراد اللقطة في مخزن جديد
  const text = readAutoBackup(storage, '2027-01-04');
  assert.ok(text);
  const s2 = newStore();
  assert.equal(s2.importJson(text).ok, true);
  assert.ok(s2.state.tasks.some(t => t.title === 'مهمة 2027-01-04'));
  assert.equal(readAutoBackup(storage, '2027-01-01'), null);
  // التخزين غير المتاح لا يرمي استثناء
  assert.equal(saveAutoBackup(null, s.state, '2027-01-04').saved, false);
});

// ------------------------------ الطباعة ------------------------------
test('الطباعة: مستند عربي RTL يتضمن العنوان والتنسيقات ويتجنب كسر وسم style', () => {
  const doc = buildPrintDocument({
    title: 'مذكرتي 2027 — التقارير',
    subtitle: 'الثلاثاء 5 يناير 2027',
    bodyHtml: '<section class="card"><h2>تقرير</h2></section>',
    cssText: 'body{color:#111}/* </style><script>alert(1)</script> */',
    generatedAtLabel: '2027-01-05 09:00'
  });
  assert.match(doc, /^<!doctype html>/);
  assert.match(doc, /<html lang="ar" dir="rtl">/);
  assert.match(doc, /<title>مذكرتي 2027 — التقارير<\/title>/);
  assert.match(doc, /class="print-doc"/);
  assert.match(doc, /<section class="card"><h2>تقرير<\/h2><\/section>/);
  assert.match(doc, /@media print|@page/);
  assert.ok(doc.includes(PRINT_EXTRA_CSS));
  assert.equal((doc.match(/<\/style>/g) || []).length, 2);
  assert.equal(doc.includes('</style><script>'), false);
  assert.equal(doc.includes('<\\/style><script>'), true);
  assert.equal(buildPrintDocument({ title: '<x>' }).includes('&lt;x&gt;'), true);
});

// ------------------------------ المزامنة السحابية ------------------------------
test('المزامنة: التحقق من الإعدادات والرفع والجلب عبر خادم محلي', async () => {
  assert.equal(validSyncConfig({ url: 'ftp://x', id: 'abcdef', pass: '12345678' }).ok, false);
  assert.equal(validSyncConfig({ url: 'http://localhost:8787', id: 'ab', pass: '12345678' }).ok, false);
  assert.equal(validSyncConfig({ url: 'http://localhost:8787', id: 'abcdef', pass: 'short' }).ok, false);
  const valid = validSyncConfig({ url: 'http://localhost:8787/', id: 'bayt_2027', pass: 'longpass1' });
  assert.equal(valid.ok, true);
  assert.equal(valid.config.url, 'http://localhost:8787');
  assert.deepEqual(normalizeSyncConfig({ url: '  http://x/ ', id: ' abcdef ', pass: '12345678' }), { url: 'http://x', id: 'abcdef', pass: '12345678' });

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mazkirati-sync-'));
  const server = createSyncServer({ dataDir: dir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}`;
  try {
    const health = await (await fetch(`${url}/health`)).json();
    assert.equal(health.ok, true);
    const cfg = { url, id: 'sync-test-1', pass: 'pass-phrase-123' };
    // لا توجد نسخة بعد
    assert.equal(await pullFromCloud(cfg), null);
    const s = newStore();
    s.saveTask({ title: 'مهمة للمزامنة', dueDate: '2027-04-01', dueTime: '08:15', reminderEnabled: true, reminderMinutes: 5 });
    const exported = s.exportJson();
    const pushed = await pushToCloud(exported, cfg);
    assert.ok(pushed.updatedAt);
    // الجلب يفك التشفير ويعيد نفس النص
    const pulled = await pullFromCloud(cfg);
    assert.equal(pulled.text, exported);
    // الخادم لا يخزن النص الصريح
    const files = await fs.readdir(dir);
    assert.equal(files.length, 1);
    const raw = await fs.readFile(path.join(dir, files[0]), 'utf8');
    assert.equal(raw.includes('مهمة للمزامنة'), false);
    assert.equal(raw.includes(cfg.pass), false);
    // عبارة مرور خاطئة تفشل عند فك التشفير في العميل
    await assert.rejects(() => pullFromCloud({ ...cfg, pass: 'wrong-pass-123' }), /مفتاح المزامنة غير مطابق|عبارة المرور/);
    // رمز صحيح لكن عبارة مرور مختلفة تُرفض من الخادم
    await assert.rejects(() => pushToCloud(exported, { ...cfg, pass: 'other-pass-123' }), /403|مفتاح المزامنة/);
    // رمز مزامنة آخر يبدأ من جديد (لا يتعارض)
    const cfg2 = { url, id: 'sync-test-2', pass: 'pass-phrase-123' };
    assert.equal(await pullFromCloud(cfg2), null);
    await pushToCloud(exported, cfg2);
    // استيراد النص المجلوب في متجر جديد
    const s2 = newStore();
    assert.equal(s2.importJson(pulled.text).ok, true);
    const t = s2.state.tasks.find(x => x.title === 'مهمة للمزامنة');
    assert.ok(t);
    assert.equal(t.dueTime, parseHM('08:15'));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(dir, { recursive: true, force: true });
  }
});
