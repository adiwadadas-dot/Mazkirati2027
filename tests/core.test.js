import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Money, Dates, parseISODate, isoDate, daysInMonth, fmtMinutes, parseHM, toEpochDay,
  parseMoneyFlexible, parseIntIn, clamp, setNumeralStyle, Hijri
} from '../js/core.js';

test('Money.format: السنتيم إلى دينار', () => {
  assert.equal(Money.format(12345), '123.45 دج');
  assert.equal(Money.format(12300), '123 دج');
  assert.equal(Money.format(0), '0 دج');
  assert.equal(Money.format(1000000, false), '10,000');
  assert.equal(Money.format(-12345), '-123.45 دج');
});

test('Money.parse: أرقام عربية وفارسية وفاصلة و«دج»', () => {
  assert.equal(Money.parse('1250.50'), 125050);
  assert.equal(Money.parse('١٢٥٠٫٥٠'), 125050);
  assert.equal(Money.parse('۱۲۵۰,۵'), 125050);
  assert.equal(Money.parse(' 1 250.5 دج '), 125050);
  assert.equal(Money.parse('1,250.50'), 125050);
  assert.equal(Money.parse('1,234'), 123400);
  assert.equal(Money.parse('12,5'), 1250);
  assert.equal(Money.parse('١٬٢٣٤٫٥٠'), 123450);
  assert.equal(Money.parse('0'), null);
  assert.equal(Money.parse('abc'), null);
  assert.equal(Money.parse('12.345'), null);
  assert.equal(Money.parse('12.340'), 1234);
  assert.equal(Money.parse(''), null);
});

test('parseMoneyFlexible: الفراغ صفر والسالب مرفوض', () => {
  assert.equal(parseMoneyFlexible(''), 0);
  assert.equal(parseMoneyFlexible('0'), 0);
  assert.equal(parseMoneyFlexible('12.5'), 1250);
  assert.equal(parseMoneyFlexible('-5'), null);
  assert.equal(parseMoneyFlexible('x'), null);
});

test('parseIntIn: حدود الأعداد الصحيحة', () => {
  assert.equal(parseIntIn('60', 1, 1440), 60);
  assert.equal(parseIntIn('٠', 0, 10), 0);
  assert.equal(parseIntIn('0', 1, 1440), null);
  assert.equal(parseIntIn('abc', 0, 10), null);
  assert.equal(clamp(150, 0, 100), 100);
});

test('التواريخ: يوم الأسبوع يطابق التقويم الحقيقي (السبت = 0)', () => {
  for (const iso of ['2027-01-01', '2027-01-02', '2027-03-15', '2028-02-29', '2026-12-23']) {
    const e = parseISODate(iso);
    const jsDay = new Date(`${iso}T00:00:00Z`).getUTCDay();
    assert.equal(Dates.dayIndex(e), (jsDay + 1) % 7, iso);
  }
  assert.equal(Dates.dayIndex(parseISODate('2027-01-02')), 0); // سبت
  assert.equal(Dates.dayName(parseISODate('2027-01-08')), 'الجمعة');
});

test('التواريخ: تحويل ISO ذهابًا وإيابًا وأيام الشهر', () => {
  assert.equal(isoDate(parseISODate('2027-08-09')), '2027-08-09');
  assert.equal(parseISODate('2027-02-30'), null);
  assert.equal(parseISODate('30-02-2027'), null);
  assert.equal(daysInMonth(2027, 2), 28);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(daysInMonth(2027, 12), 31);
});

test('التواريخ: التنسيق العربي', () => {
  assert.equal(Dates.formatShort(parseISODate('2027-01-05')), '5 يناير 2027');
  assert.equal(Dates.formatFull(parseISODate('2027-01-05')), 'الثلاثاء 5 يناير 2027');
  assert.equal(Dates.formatDM(parseISODate('2027-01-05')), '5 يناير');
  assert.equal(Dates.formatMonthYear(2027, 1), 'يناير 2027');
  assert.equal(Dates.formatTime(1260), '9:00 م');
  assert.equal(Dates.formatTime(600), '10:00 ص');
  assert.equal(Dates.formatTime(0), '12:00 ص');
  assert.equal(Dates.formatTime(720), '12:00 م');
});

test('صمام الأمان: الخميس 9 م أو الجمعة 10 ص مع التمديد', () => {
  const sat = parseISODate('2027-01-02');
  const thu = Dates.safetyValveSlot('مساء الخميس', sat, 0);
  assert.equal(thu.day, parseISODate('2027-01-07'));
  assert.equal(thu.time, 1260);

  const fri = Dates.safetyValveSlot('ساعتان من عطلة الجمعة', sat, 0);
  assert.equal(fri.day, parseISODate('2027-01-08'));
  assert.equal(fri.time, 600);

  // يوم الخميس بعد الوقت المحدد: ينتقل إلى الخميس القادم
  const thuE = parseISODate('2027-01-07');
  assert.equal(Dates.safetyValveSlot('مساء الخميس', thuE, 1260).day, parseISODate('2027-01-14'));
  assert.equal(Dates.safetyValveSlot('مساء الخميس', thuE, 0).day, thuE);
});

test('الدقائق: تنسيق وتحليل', () => {
  assert.equal(fmtMinutes(90), '1 س 30 د');
  assert.equal(fmtMinutes(45), '45 د');
  assert.equal(fmtMinutes(60), '1 س');
  assert.equal(fmtMinutes(0), '0 د');
  assert.equal(parseHM('08:30'), 510);
  assert.equal(parseHM('23:59'), 1439);
  assert.equal(parseHM('24:00'), null);
  assert.equal(parseHM(''), null);
  assert.equal(toEpochDay(1970, 1, 1), 0);
});

test('التقويم الهجري الثانوي', () => {
  const e = parseISODate('2026-12-23');
  const h = Hijri.fromEpoch(e);
  assert.equal(h.year, 1448);
  assert.equal(h.monthName, 'رجب');
  assert.ok(h.day >= 13 && h.day <= 15, `اليوم الهجري: ${h.day}`);
  assert.match(Hijri.format(e), /هـ/);
  assert.match(Hijri.format(e), /رجب/);
  assert.match(Hijri.monthLabel(e), /1448/);
  // اليوم التالي يختلف نصًا
  assert.notEqual(Hijri.format(e), Hijri.format(e + 1));
  const approx = Hijri.approximate(e);
  assert.equal(approx.year, 1448);
  assert.equal(approx.monthName, 'رجب');
});

test('نمط عرض الأرقام: لاتينية أو عربية-هندية', () => {
  setNumeralStyle('arabic');
  assert.equal(Money.format(123456), '١٬٢٣٤٫٥٦ دج');
  assert.equal(Money.format(1000000, false), '١٠٬٠٠٠');
  assert.match(Hijri.format(parseISODate('2026-12-23')), /^[٠-٩]+ رجب ١٤٤٨ هـ$/);
  setNumeralStyle('latin');
  assert.equal(Money.format(123456), '1,234.56 دج');
  assert.equal(Money.format(1000000, false), '10,000');
});
