// core.js — ثوابت التطبيق + أدوات المال والتواريخ (دوال نقية تعمل في المتصفح وفي Node للاختبارات)

export const APP_NAME = 'مذكرتي 2027';
export const APP_TAGLINE = 'التخلية قبل التحلية';
export const APP_VERSION = '1.1.0';

// ------------------------------ ثوابت ------------------------------
export const GOAL_FIELDS = ['إيماني', 'مهني', 'علمي', 'شخصي', 'مالي'];
export const GOAL_STATUSES = ['لم يبدأ', 'قيد التنفيذ', 'مكتمل', 'مؤجل', 'ملغى'];
export const TASK_STATUSES = ['لم يبدأ', 'قيد التنفيذ', 'مكتمل', 'مؤجل', 'ملغى'];
export const PRIORITIES = ['عالية', 'متوسطة', 'منخفضة'];
export const PERIODS = ['صباح', 'دوام', 'مساء', 'قبل النوم'];
export const TASK_PERIODS = ['غير محدد', ...PERIODS];
export const PERIOD_TIMES = {
  'صباح': [300, 480],
  'دوام': [480, 1200],
  'مساء': [1230, 1320],
  'قبل النوم': [1350, 1410]
};
export const DAYS_AR = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
export const DAYS_SHORT = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
export const EMERGENCY_TYPES = ['محل', 'صيانة', 'عائلة', 'مشوار', 'صحة', 'إدارة', 'مال', 'شخصي', 'أخرى'];
export const URGENCIES = ['فوري', 'عاجل', 'متوسط', 'منخفض'];
export const EMERGENCY_STATUSES = ['مفتوح', 'منجز', 'يحتاج إعادة جدولة', 'ملغى'];
export const PAYMENT_METHODS = ['نقدًا', 'حساب بنكي', 'أخرى'];
export const SCOPES = ['شخصي', 'المحل'];
export const EXPENSE_TYPES = ['مصروف عادي', 'مصروف طارئ'];
export const INCOME_TYPES = ['بيع', 'تصليح', 'راتب', 'أرباح', 'دخل إضافي', 'أخرى'];
export const DEBT_DIRECTIONS = ['عليّ', 'لي'];
export const DEBT_TYPES = ['قرض شخصي', 'تقسيط', 'دين محل / مورد', 'سلفة', 'أخرى'];
export const PRODUCT_CATEGORIES = ['هواتف', 'إكسسوارات', 'قطع غيار', 'أخرى'];
export const OPERATION_TYPES = ['بيع', 'تصليح'];
export const NOTE_CATEGORIES = [
  'ملاحظة يومية', 'أفكار جديدة', 'مستجدات المحل', 'أمور شخصية',
  'ملاحظات مالية', 'أهداف مستقبلية', 'دروس مستفادة'
];
export const NOTE_LINK_TYPES = ['لا شيء', 'يوم', 'مهمة', 'دين', 'مصروف'];
export const SAFETY_VALVE_OPTIONS = ['مساء الخميس', 'ساعتان من عطلة الجمعة', 'وقت مخصص'];
export const DEFAULT_EXPENSE_CATEGORIES = [
  'الطعام والمواد الغذائية', 'الخضروات والفواكه', 'اللحوم', 'الحليب ومشتقاته',
  'النقل والوقود', 'الصحة', 'المنزل', 'الأسرة', 'المحل', 'صيانة وإصلاح',
  'التعليم والكتب', 'الاتصالات والإنترنت', 'الترفيه', 'مصروفات طارئة', 'أخرى'
];
export const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];
export const MONTHS_SHORT = ['ينا', 'فبر', 'مار', 'أبر', 'ماي', 'يون', 'يول', 'أغس', 'سبت', 'أكت', 'نوف', 'ديس'];

export const Priority = {
  label(level) {
    return level === 1 || level === '1' ? 'عالية' : level === 3 || level === '3' ? 'منخفضة' : 'متوسطة';
  }
};

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function nextId(list) {
  let m = 0;
  for (const x of list || []) if (typeof x.id === 'number' && x.id > m) m = x.id;
  return m + 1;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

// ------------------------------ المال (كل المبالغ بالسنتيم) ------------------------------
// نمط عرض الأرقام: لاتينية (0123) أو عربية-هندية (٠١٢٣) — إعداد عرض فقط، والتخزين رقمي.
let numeralStyle = 'latin';

export function setNumeralStyle(style) {
  numeralStyle = style === 'arabic' ? 'arabic' : 'latin';
}

export function getNumeralStyle() {
  return numeralStyle;
}

export function arabicDigits(text) {
  return String(text ?? '').replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function normalizeMoneyText(input) {
  let s = String(input ?? '').trim();
  if (!s) return '';
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c >= 0x0660 && c <= 0x0669) out += String(c - 0x0660);        // ٠..٩
    else if (c >= 0x06F0 && c <= 0x06F9) out += String(c - 0x06F0);   // ۰..۹
    else if (ch === '٫') out += '.';                                  // الفاصلة العشرية العربية
    else if (ch === '٬') out += '';                                   // فاصلة الآلاف العربية
    else out += ch;
  }
  out = out.replace(/دج/g, '').replace(/DZD/gi, '').replace(/[\s\u00A0]/g, '');
  // الفاصلة: آلاف إن وُجدت نقطة عشرية أو كان النمط 1,234,567، وإلا فهي عشرية
  if (out.includes('.')) out = out.replace(/,/g, '');
  else if (/^\d{1,3}(,\d{3})+$/.test(out)) out = out.replace(/,/g, '');
  else out = out.replace(/,/g, '.');
  return out;
}

function parseCents(input, allowZero) {
  const s = normalizeMoneyText(input);
  if (!s) return null;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const whole = m[1];
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (frac.length > 2) return null;
  const cents = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (allowZero ? cents < 0n : cents <= 0n) return null;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(cents);
}

export const Money = {
  /** تنسيق السنتيم إلى نص بالدينار: 12345 → "123.45 دج" */
  format(cents, withCurrency = true) {
    const neg = cents < 0;
    const a = Math.abs(Math.trunc(cents || 0));
    const whole = Math.floor(a / 100);
    const frac = a % 100;
    let s = whole.toLocaleString('en-US');
    if (frac !== 0) s += '.' + pad2(frac).replace(/0+$/, '');
    let out = (neg ? '-' : '') + s;
    if (numeralStyle === 'arabic') out = arabicDigits(out).replace(/,/g, '٬').replace(/\./g, '٫');
    return out + (withCurrency ? ' دج' : '');
  },
  /** يحوّل نصًا مُدخلًا (أرقام عربية/فارسية، فاصلة، "دج") إلى سنتيم. يعيد null إذا كان غير صالح أو ≤ 0 */
  parse(input) {
    return parseCents(input, false);
  }
};

/** أرقام غير سالبة للأسعار والتكاليف: الفراغ = 0، ويرفض السالب والنصوص غير الصالحة (يعيد null) */
export function parseMoneyFlexible(input) {
  const s = normalizeMoneyText(input);
  if (!s) return 0;
  return parseCents(s, true);
}

/** يحوّل نصًا إلى عدد صحيح ضمن حدود؛ يعيد null عند الخطأ */
export function parseIntIn(input, min, max) {
  const s = String(input ?? '').trim();
  let digits = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c >= 0x0660 && c <= 0x0669) digits += String(c - 0x0660);
    else if (c >= 0x06F0 && c <= 0x06F9) digits += String(c - 0x06F0);
    else digits += ch;
  }
  if (!/^-?\d+$/.test(digits.trim())) return null;
  const n = Number(digits.trim());
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

// ------------------------------ التواريخ (epochDay = عدد الأيام منذ 1970-01-01) ------------------------------
const DAY_MS = 86400000;

export function toEpochDay(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromEpochDay(epoch) {
  const dt = new Date(epoch * DAY_MS);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

export function parseISODate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return toEpochDay(y, mo, d);
}

export function isoDate(epoch) {
  const p = fromEpochDay(epoch);
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** يحوّل "HH:MM" إلى دقائق من منتصف الليل، أو null إذا كان فارغًا/غير صالح */
export function parseHM(str) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function hmString(minutes) {
  if (minutes == null) return '';
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

function localDayFromDate(now) {
  return toEpochDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export const Dates = {
  MONTHS,
  /** 0 = السبت ... 6 = الجمعة */
  dayIndex(epoch) {
    return (((epoch + 5) % 7) + 7) % 7;
  },
  dayName(epoch) {
    return DAYS_AR[Dates.dayIndex(epoch)];
  },
  formatShort(epoch) {
    const p = fromEpochDay(epoch);
    return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
  },
  formatFull(epoch) {
    return `${Dates.dayName(epoch)} ${Dates.formatShort(epoch)}`;
  },
  formatDM(epoch) {
    const p = fromEpochDay(epoch);
    return `${p.d} ${MONTHS[p.m - 1]}`;
  },
  formatMonthYear(year, month) {
    return `${MONTHS[month - 1]} ${year}`;
  },
  /** 1230 → "8:30 م" */
  formatTime(minutes) {
    if (minutes == null) return '';
    let m = ((Math.trunc(minutes) % 1440) + 1440) % 1440;
    const h24 = Math.floor(m / 60);
    const mm = m % 60;
    const suffix = h24 < 12 ? 'ص' : 'م';
    const h12 = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;
    return `${h12}:${pad2(mm)} ${suffix}`;
  },
  todayEpoch(now = new Date()) {
    return localDayFromDate(now);
  },
  nowMinutes(now = new Date()) {
    return now.getHours() * 60 + now.getMinutes();
  },
  parseISO: parseISODate,
  iso: isoDate,
  /**
   * موعد صمام الأمان الأسبوعي القادم حسب الخيار المحفوظ:
   * "ساعتان من عطلة الجمعة" → الجمعة 10:00 ص، وغيرها → الخميس 9:00 م.
   */
  safetyValveSlot(option, todayEpoch, nowMinutes) {
    const friday = String(option || '').startsWith('ساعتان');
    const target = friday ? 6 : 5;
    const time = friday ? 600 : 1260;
    let delta = (target - Dates.dayIndex(todayEpoch) + 7) % 7;
    if (delta === 0 && nowMinutes >= time) delta = 7;
    return { day: todayEpoch + delta, time };
  },
  greeting(hour) {
    const h = hour == null ? new Date().getHours() : hour;
    return h < 12 ? 'صباح الخير' : h < 17 ? 'طاب نهارك' : 'مساء الخير';
  },
  timestamp(ts) {
    const dt = new Date(ts);
    return `${dt.getFullYear()}/${pad2(dt.getMonth() + 1)}/${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  }
};

// ------------------------------ التقويم الهجري (تقويم ثانوي) ------------------------------
export const HIJRI_MONTHS = [
  'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'
];

const hijriFormatter = (() => {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
    });
  } catch (e) {
    return null;
  }
})();

/** التقويم الهجري (أم القرى عند توفر Intl، وإلا حساب جدولي تقديري) */
export const Hijri = {
  months: HIJRI_MONTHS,
  /** يعيد { day, month, year, monthName } */
  fromEpoch(epoch) {
    const date = new Date(epoch * DAY_MS);
    if (hijriFormatter) {
      try {
        const parts = hijriFormatter.formatToParts(date);
        const get = type => (parts.find(p => p.type === type) || {}).value || '';
        const day = Number(get('day'));
        const year = Number(get('year'));
        const monthName = get('month');
        const month = HIJRI_MONTHS.indexOf(monthName) + 1;
        if (day && year && monthName) return { day, month, year, monthName };
      } catch (e) {
        // ننتقل إلى الحساب التقديري
      }
    }
    return Hijri.approximate(epoch);
  },
  /** حساب جدولي تقديري (لا يُعتمد للتواريخ الشرعية الدقيقة) */
  approximate(epoch) {
    const jd = epoch + 2440588;
    const l0 = Math.floor(jd) - 1948440 + 10632;
    const n = Math.floor((l0 - 1) / 10631);
    let l = l0 - 10631 * n + 354;
    const j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) + Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
    l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
    const month = Math.floor((24 * l) / 709);
    const day = l - Math.floor((709 * month) / 24);
    const year = 30 * n + j - 30;
    return { day, month, year, monthName: HIJRI_MONTHS[month - 1] || '' };
  },
  /** «14 رجب 1448 هـ» */
  format(epoch) {
    const h = Hijri.fromEpoch(epoch);
    const s = `${h.day} ${h.monthName} ${h.year} هـ`;
    return numeralStyle === 'arabic' ? arabicDigits(s) : s;
  },
  /** «14 رجب» */
  short(epoch) {
    const h = Hijri.fromEpoch(epoch);
    const s = `${h.day} ${h.monthName}`;
    return numeralStyle === 'arabic' ? arabicDigits(s) : s;
  },
  /** «رجب 1448 هـ» */
  monthLabel(epoch) {
    const h = Hijri.fromEpoch(epoch);
    const s = `${h.monthName} ${h.year} هـ`;
    return numeralStyle === 'arabic' ? arabicDigits(s) : s;
  },
  /** رقم اليوم الهجري فقط (لخلايا التقويم) — بأرقام لاتينية لتناسقها مع اليوم الميلادي */
  dayNumber(epoch) {
    return String(Hijri.fromEpoch(epoch).day);
  }
};

/** يحوّل الدقائق إلى نص مختصر: 90 → "1 س 30 د" */
export function fmtMinutes(minutes) {
  const m = Math.max(0, Math.trunc(minutes || 0));
  if (m === 0) return '0 د';
  if (m < 60) return `${m} د`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h} س` + (r > 0 ? ` ${r} د` : '');
}

export function fractionText(part, total) {
  if (!total || total <= 0) return '0%';
  return `${Math.floor((part * 100) / total)}%`;
}
