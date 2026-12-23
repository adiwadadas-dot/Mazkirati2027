// seed.js — نصوص الخطة الأصلية المستخرجة من الملفين المرفقين (PDF) + بناء الحالة الأولية.
// لا توجد أي بيانات مالية أو إنجازات وهمية: كل المهام الأصلية «لم يبدأ» وتقدمها 0.
import {
  Dates, DEFAULT_EXPENSE_CATEGORIES, MONTHS, PERIODS, PERIOD_TIMES,
  parseISODate, fromEpochDay, toEpochDay
} from './core.js';

export const PlanReference = {
  PLAN_TITLE: 'مذكرة عام 2027م: التخلية قبل التحلية',
  PLAN_SUBTITLE: 'النسخة شبه المرنة الشاملة — مذكرة المتابعة اليومية والشهرية',
  SLOGAN: 'نظّم وقتك، اضبط مالك، تابع أهدافك، واستوعب الطوارئ دون أن تفقد مسارك',
  WEEKLY_TITLE: 'الجدول الأسبوعي المتوازن — خطة 2027م',
  WEEKLY_SUBTITLE: 'مُكيَّف لمشاريعك الفعلية ودوام المحل (8:00 ص – 8:00 م): بيع الهواتف والإكسسوارات + التصليح',
  GOLDEN_RULE: 'التخلية قبل التحلية',
  SEED_SOURCE: 'المصدر: notebook2027fullyear (1).pdf + weeklyschedule2027 (2).pdf',
  QUARTERS: [
    { quarter: 1, name: 'التخلية', title: 'الربع الأول: التخلية وتنظيم المحل وإغلاق الوثائق', period: 'يناير – مارس 2027', focus: 'الفجر والأوراد، ترتيب المحل وتطبيق السلع، رخصة السياقة وعقد الزواج، صندوق العمرة، القراءة والرياضة.' },
    { quarter: 2, name: 'التأسيس', title: 'الربع الثاني: تدريب العاملين وتطوير المحل واللغة الجديدة', period: 'أبريل – يونيو 2027', focus: 'تدريب العاملين في المحل وتطوير المبيعات، البدء الجاد في اللغة الجديدة، وتجهيز ترتيبات العمرة.' },
    { quarter: 3, name: 'التحلية', title: 'الربع الثالث: أداء العمرة وتأليف الكتاب بالذكاء الاصطناعي', period: 'يوليو – سبتمبر 2027', focus: 'أداء العمرة بإذن الله (بثبات العاملين في المحل)، ومشروع تأليف الكتاب بالذكاء الاصطناعي.' },
    { quarter: 4, name: 'الحصاد', title: 'الربع الرابع: مشروع الزواج الثاني والحصاد السنوي', period: 'أكتوبر – ديسمبر 2027', focus: 'مشروع الزواج الثاني، الجرد السنوي للمحل وتقييم العاملين، ولوحة حصاد العام.' }
  ],
  OPERATING_RULES: [
    { label: 'ثابت', text: 'الكتل الثابتة (لا تُمس): صلاة الفجر والأوراد، القراءة الصباحية (20 د)، والنوم قبل 11:00 م.' },
    { label: 'مرن', text: 'الكتل المرنة (تبدل عند الطوارئ): إذا طرأ عطل صيانة مستعجل أو مشوار مفاجئ، لا تُلغِ المهمة، بل رحّلها إلى «صمام الأمان الأسبوعي» (مساء الخميس أو ساعتان في عطلة الجمعة)؛ وتدريب العاملين في Q2 هو الذي سيحرر وقتك للعمرة وما بعدها.' }
  ],
  DAILY_TEMPLATE: [
    { period: 'صباح', title: 'الصباح (قبل 8 ص)', flexibility: 'ثابت', text: 'صلاة الفجر + الأوراد + 20–45 دقيقة للمشروع العلمي المعتمد في الربع.' },
    { period: 'دوام', title: 'الدوام (8 ص – 8 م)', flexibility: 'شبه مرن', text: 'البيع والتصليح + ساعة غداء للراحة + نافذة 30 د لامتصاص الأعمال المستجدة أو تدريب العاملين.' },
    { period: 'مساء', title: 'المساء (8:30 – 10 م)', flexibility: 'مرن', text: 'رياضة خفيفة (20 د) أو لغة، وعند طارئ عمل تُؤجَّل إلى مساء الخميس / عطلة الجمعة.' },
    { period: 'قبل النوم', title: 'قبل النوم (10:30 م)', flexibility: 'ثابت', text: 'إغلاق الشاشات، محاسبة يومية سريعة، ونوم مبكر لحماية الفجر.' }
  ],
  EVENING_PROGRESSION: [
    { tag: 'Q1', text: 'الربع الأول (Q1): الصباح للقراءة (20 د)، والعمل لتطبيق السلع، والمساء للرياضة الخفيفة.' },
    { tag: 'Q2', text: 'الربع الثاني (Q2): يُضاف للصباح أو المساء 25 د للغة الجديدة + خطة تطوير المحل.' },
    { tag: 'Q3', text: 'الربع الثالث (Q3): الصباح لتأليف الكتاب بالذكاء الاصطناعي (45 د) بعد استقرار العمل.' }
  ],
  EXECUTION_RULES: [
    'تسجيل فوري: كل قطعة تُباع أو تُصلَّح تُسجَّل فورًا في التطبيق لتعرف الأكثر مبيعًا.',
    'ساعة الغداء للراحة: افصل ذهنك عن الهاتف والمحل لتكمل يومك بنشاط.',
    'حماية الفجر: النوم عند 10:30–11:00 م هو مفتاح الاستيقاظ باكرًا.'
  ],
  HARVEST_AXES: ['إيماني', 'مهني', 'علمي', 'شخصي'],
  HARVEST_GOALS_2027: {
    'إيماني': 'الاستيقاظ باكرًا، الصلاة في وقتها، الأوراد، وأداء العمرة.',
    'مهني': 'ترتيب السلع، تطبيق الإدارة، تدريب العاملين، وتطوير المبيعات.',
    'علمي': 'القراءة المستمرة، اللغة الجديدة، وتأليف الكتاب بالذكاء الاصطناعي.',
    'شخصي': 'التوثيقان، الرياضة المستمرة، ومشروع الزواج الثاني.'
  }
};

export const SeedData = {
  PLAN_YEAR: 2027,

  ANNUAL_GOALS: [
    { title: PlanReference.HARVEST_GOALS_2027['إيماني'], field: 'إيماني', priority: 1, label: 'المحور الإيماني' },
    { title: PlanReference.HARVEST_GOALS_2027['مهني'], field: 'مهني', priority: 1, label: 'المحور المهني (المحل)' },
    { title: PlanReference.HARVEST_GOALS_2027['علمي'], field: 'علمي', priority: 1, label: 'المحور العلمي' },
    { title: PlanReference.HARVEST_GOALS_2027['شخصي'], field: 'شخصي', priority: 1, label: 'المحور الشخصي' }
  ],
  ANNUAL_NOTE: 'من لوحة الحصاد السنوي لعام 2027م',

  /** أولويات كل شهر الثلاث كما وردت في المذكرة (36 أولوية). */
  MONTHLY_GOALS: [
    // يناير
    { title: 'تثبيت الفجر والأوراد، النوم قبل 11:00 م، وبدء الادخار لأداء العمرة.', field: 'إيماني', quarter: 1, month: 1, priority: 1, label: 'أولوية 1 (إيماني)' },
    { title: 'ترتيب سلع المحل وفصل طاولة التصليح وتنصيب تطبيق إدارة السلع.', field: 'مهني', quarter: 1, month: 1, priority: 2, label: 'أولوية 2 (مهني)' },
    { title: 'تقديم ملف رخصة السياقة، وقراءة 20 دقيقة صباحًا (مع حفظ نافذة طوارئ).', field: 'شخصي', quarter: 1, month: 1, priority: 3, label: 'أولوية 3 (شخصي)' },
    // فبراير
    { title: 'تسجيل 100% من المبيعات والتصليح، وكتابة خطوات البيع تمهيدًا لتدريب العاملين.', field: 'مهني', quarter: 1, month: 2, priority: 1, label: 'أولوية 1 (مهني)' },
    { title: 'متابعة إجراءات عقد الزواج، وإدخال الرياضة الخفيفة 4 مرات أسبوعيًا.', field: 'شخصي', quarter: 1, month: 2, priority: 2, label: 'أولوية 2 (شخصي)' },
    { title: 'الاستمرار في القراءة الصباحية اليومية (20 دقيقة) دون انقطاع.', field: 'علمي', quarter: 1, month: 2, priority: 3, label: 'أولوية 3 (علمي)' },
    // مارس
    { title: 'استلام رخصة السياقة وعقد الزواج وإغلاق الملفات الإدارية نهائيًا.', field: 'شخصي', quarter: 1, month: 3, priority: 1, label: 'أولوية 1 (شخصي)' },
    { title: 'تحسين واجهة السلع الأكثر مبيعًا، وتجهيز خطة تدريب العاملين للربع الثاني.', field: 'مهني', quarter: 1, month: 3, priority: 2, label: 'أولوية 2 (مهني)' },
    { title: 'انتقاء منهج ومصادر اللغة الجديدة استعدادًا للانطلاق في أبريل.', field: 'علمي', quarter: 1, month: 3, priority: 3, label: 'أولوية 3 (علمي)' },
    // أبريل
    { title: 'تدريب العاملين في المحل على تطبيق السلع واستقبال الزبائن وتطوير العرض.', field: 'مهني', quarter: 2, month: 4, priority: 1, label: 'أولوية 1 (مهني)' },
    { title: 'بدء دراسة اللغة الجديدة (25 دقيقة × 4–5 مرات أسبوعيًا).', field: 'علمي', quarter: 2, month: 4, priority: 2, label: 'أولوية 2 (علمي)' },
    { title: 'المحافظة على الفجر والأوراد والقراءة الصباحية والرياضة الخفيفة.', field: 'إيماني', quarter: 2, month: 4, priority: 3, label: 'أولوية 3 (ثابت)', notes: 'التصنيف كما ورد في المذكرة: ثابت.' },
    // مايو
    { title: 'رفع كفاءة العاملين في الصيانة الأولية وزيادة المبيعات دون اعتماد كلي عليك.', field: 'مهني', quarter: 2, month: 5, priority: 1, label: 'أولوية 1 (مهني)' },
    { title: 'الانتقال في اللغة إلى الجمل اليومية والاستماع المركز.', field: 'علمي', quarter: 2, month: 5, priority: 2, label: 'أولوية 2 (علمي)' },
    { title: 'مراجعة الجاهزية المالية والإدارية لتحديد موعد أداء العمرة.', field: 'إيماني', quarter: 2, month: 5, priority: 3, label: 'أولوية 3 (إيماني)' },
    // يونيو
    { title: 'جرد نصف سنوي لأداء المحل والعاملين ومقارنة المبيعات بالربع الأول.', field: 'مهني', quarter: 2, month: 6, priority: 1, label: 'أولوية 1 (مراجعة)', notes: 'التصنيف كما ورد في المذكرة: مراجعة.' },
    { title: 'اختبار مستوى اللغة بعد 3 أشهر، وتحديد موضوع وفهرس الكتاب.', field: 'علمي', quarter: 2, month: 6, priority: 2, label: 'أولوية 2 (علمي)' },
    { title: 'إتمام ترتيبات السفر لأداء العمرة وتكليف العاملين بإدارة المحل خلال الغياب.', field: 'إيماني', quarter: 2, month: 6, priority: 3, label: 'أولوية 3 (إيماني)' },
    // يوليو
    { title: 'أداء العمرة بخشوع وتفرغ روحي مع متابعة تقارير المحل عن بُعد.', field: 'إيماني', quarter: 3, month: 7, priority: 1, label: 'أولوية 1 (إيماني)' },
    { title: 'اعتماد فهرس الكتاب والبدء في كتابة الفصول الأولى صباحًا.', field: 'علمي', quarter: 3, month: 7, priority: 2, label: 'أولوية 2 (علمي)' },
    { title: 'تقييم قدرة العاملين على تشغيل المحل بكفاءة واستقلالية.', field: 'مهني', quarter: 3, month: 7, priority: 3, label: 'أولوية 3 (مهني)' },
    // أغسطس
    { title: 'إتمام كتابة بقية فصول الكتاب بالاستعانة المنضبطة بالذكاء الاصطناعي.', field: 'علمي', quarter: 3, month: 8, priority: 1, label: 'أولوية 1 (علمي)' },
    { title: 'مراجعة هامش الربح في قسم التصليح مقارنة بقسم البيع.', field: 'مهني', quarter: 3, month: 8, priority: 2, label: 'أولوية 2 (مهني)' },
    { title: 'الاستمرار في الرياضة الخفيفة وحماية وقت الراحة الأسرية.', field: 'شخصي', quarter: 3, month: 8, priority: 3, label: 'أولوية 3 (شخصي)' },
    // سبتمبر
    { title: 'التنقيح النهائي للكتاب ومراجعته وتجهيزه للطباعة أو النشر.', field: 'علمي', quarter: 3, month: 9, priority: 1, label: 'أولوية 1 (علمي)' },
    { title: 'تقييم المدخرات الناتجة عن تطوير المحل استعدادًا للربع الرابع.', field: 'مالي', quarter: 3, month: 9, priority: 2, label: 'أولوية 2 (مالي)' },
    { title: 'تثبيت العادات الإيمانية واللغوية دون فتور.', field: 'إيماني', quarter: 3, month: 9, priority: 3, label: 'أولوية 3 (ثابت)', notes: 'التصنيف كما ورد في المذكرة: ثابت.' },
    // أكتوبر
    { title: 'بدء الخطوات العملية والترتيبات الأسرية والمالية للزواج الثاني.', field: 'شخصي', quarter: 4, month: 10, priority: 1, label: 'أولوية 1 (شخصي)' },
    { title: 'تثبيت استقلالية العاملين في المحل وتقليل التدخل اليومي في الروتين.', field: 'مهني', quarter: 4, month: 10, priority: 2, label: 'أولوية 2 (مهني)' },
    { title: 'قراءة خفيفة ومراجعة للغة دون ضغط مشاريع جديدة.', field: 'علمي', quarter: 4, month: 10, priority: 3, label: 'أولوية 3 (علمي)' },
    // نوفمبر
    { title: 'استكمال التجهيزات النهائية لمشروع الزواج الثاني بتوازن وحكمة.', field: 'شخصي', quarter: 4, month: 11, priority: 1, label: 'أولوية 1 (شخصي)' },
    { title: 'متابعة جرد المحل وتأمين السلع الأساسية قبل نهاية السنة.', field: 'مهني', quarter: 4, month: 11, priority: 2, label: 'أولوية 2 (مهني)' },
    { title: 'الثبات على صلاة الفجر والأوراد وشكر النعم.', field: 'إيماني', quarter: 4, month: 11, priority: 3, label: 'أولوية 3 (إيماني)' },
    // ديسمبر
    { title: 'إتمام مشروع الزواج الثاني وبناء التوازن الأسري الجديد.', field: 'شخصي', quarter: 4, month: 12, priority: 1, label: 'أولوية 1 (شخصي)' },
    { title: 'الجرد السنوي للمحل وتقييم العاملين وتحديد خطة التوسع لعام 2028م.', field: 'مهني', quarter: 4, month: 12, priority: 2, label: 'أولوية 2 (مهني)' },
    { title: 'تقييم إنجازات 2027 كاملةً في لوحة الحصاد الختامية.', field: 'شخصي', quarter: 4, month: 12, priority: 3, label: 'أولوية 3 (مراجعة)', notes: 'التصنيف كما ورد في المذكرة: مراجعة.' }
  ],

  /** المهام الأسبوعية المرتبة (30 مهمة) كما وردت في المذكرة. */
  WEEKLY_TASKS: [
    { title: 'ضبط النوم والاستيقاظ للفجر، وتصفية إشعارات الهاتف المشتتة.', quarter: 1, week: 1, weekLabel: '1', start: '2027-01-01', end: '2027-01-07' },
    { title: 'فرز وترتيب سلع المحل (الهواتف والإكسسوارات) وفصل طاولة التصليح.', quarter: 1, week: 2, weekLabel: '2', start: '2027-01-08', end: '2027-01-14' },
    { title: 'اختيار وتنصيب تطبيق إدارة السلع وإدخال الأصناف الأساسية.', quarter: 1, week: 3, weekLabel: '3', start: '2027-01-15', end: '2027-01-21' },
    { title: 'تقديم ملف رخصة السياقة، وفتح حصالة/توفير مخصص لأداء العمرة.', quarter: 1, week: 4, weekLabel: '4', start: '2027-01-22', end: '2027-01-31' },
    { title: 'استكمال إدخال سلع المحل وقطع الغيار، وتدوين خطوات العمل لتدريب العاملين.', quarter: 1, week: 5, weekLabel: '5', start: '2027-02-01', end: '2027-02-07' },
    { title: 'تجهيز ومتابعة إجراءات عقد الزواج، وتثبيت 20 دقيقة قراءة صباحية.', quarter: 1, week: 6, weekLabel: '6', start: '2027-02-08', end: '2027-02-14' },
    { title: 'أول جرد عبر التطبيق لمعرفة أكثر 10 سلع مبيعًا وأقلها حركة.', quarter: 1, week: 7, weekLabel: '7', start: '2027-02-15', end: '2027-02-21' },
    { title: 'إدخال الرياضة الخفيفة (15–20 د) أربع مرات أسبوعيًا دون إرهاق.', quarter: 1, week: 8, weekLabel: '8', start: '2027-02-22', end: '2027-02-28' },
    { title: 'متابعة استلام رخصة السياقة وعقد الزواج وإغلاق ملفهما الإداري.', quarter: 1, week: 9, weekLabel: '9', start: '2027-03-01', end: '2027-03-07' },
    { title: 'تحسين عرض السلع الأكثر مبيعًا وإعداد دليل مبسط لتدريب العاملين.', quarter: 1, week: 10, weekLabel: '10', start: '2027-03-08', end: '2027-03-14' },
    { title: 'اختيار منهج اللغة الجديدة الذي سيبدأ في أبريل دون البدء فيه بعد.', quarter: 1, week: 11, weekLabel: '11', start: '2027-03-15', end: '2027-03-21' },
    { title: 'الجرد الختامي للربع الأول واعتماد خطة تطوير المحل وتدريب العاملين.', quarter: 1, week: 12, weekLabel: '12', start: '2027-03-22', end: '2027-03-31' },
    { title: 'بدء تدريب العاملين في المحل (البيع والتطبيق) + افتتاح دراسة اللغة (25 د).', quarter: 2, week: 13, weekLabel: '13–14', start: '2027-04-01', end: '2027-04-14' },
    { title: 'تدريب العاملين على أساسيات الصيانة البسيطة وتثبيت روتين اللغة 4 مرات.', quarter: 2, week: 15, weekLabel: '15–16', start: '2027-04-15', end: '2027-04-30' },
    { title: 'تقييم أداء العاملين وتخفيف العبء التشغيلي عنك، ومراجعة أرباح أبريل.', quarter: 2, week: 17, weekLabel: '17–18', start: '2027-05-01', end: '2027-05-14' },
    { title: 'تطبيق عملي للغة الجديدة، ومراجعة توفر ميزانية وموعد أداء العمرة.', quarter: 2, week: 19, weekLabel: '19–20', start: '2027-05-15', end: '2027-05-31' },
    { title: 'تنظيم مخزون قطع الغيار، وتفويض المهام اليومية الروتينية للعاملين.', quarter: 2, week: 21, weekLabel: '21–22', start: '2027-06-01', end: '2027-06-15' },
    { title: 'تقييم نصف سنوي شامل، وإتمام حجز وترتيبات رحلة العمرة.', quarter: 2, week: 23, weekLabel: '23–26', start: '2027-06-16', end: '2027-06-30' },
    { title: 'أداء العمرة بإذن الله (مع متابعة المحل عن بُعد عبر التطبيق والعاملين).', quarter: 3, week: 27, weekLabel: '27–28', start: '2027-07-01', end: '2027-07-14' },
    { title: 'العودة بروح متجددة، واعتماد فهرس الكتاب وتخصيص 45 د صباحية للتأليف.', quarter: 3, week: 29, weekLabel: '29–30', start: '2027-07-15', end: '2027-07-31' },
    { title: 'كتابة النصف الأول من الكتاب بالاستعانة بالذكاء الاصطناعي المنضبط.', quarter: 3, week: 31, weekLabel: '31–32', start: '2027-08-01', end: '2027-08-14' },
    { title: 'إتمام المسودة الأولى للكتاب، مع الحفاظ على مراجعة اللغة (20 د).', quarter: 3, week: 33, weekLabel: '33–35', start: '2027-08-15', end: '2027-08-31' },
    { title: 'تنقيح الكتاب وتدقيقه لغويًا وعلميًا وتجهيزه للإخراج النهائي.', quarter: 3, week: 36, weekLabel: '36–37', start: '2027-09-01', end: '2027-09-15' },
    { title: 'ختم مشروع الكتاب، وتجهيز الميزانية والترتيبات الأولية للربع الرابع.', quarter: 3, week: 38, weekLabel: '38–39', start: '2027-09-16', end: '2027-09-30' },
    { title: 'بدء الترتيبات العملية لمشروع الزواج الثاني وتنظيم الالتزامات المالية.', quarter: 4, week: 40, weekLabel: '40–41', start: '2027-10-01', end: '2027-10-14' },
    { title: 'اعتماد العاملين على نظام المحل اليومي لتفرغ وقتك للترتيبات الأسرية.', quarter: 4, week: 42, weekLabel: '42–43', start: '2027-10-15', end: '2027-10-31' },
    { title: 'متابعة إجراءات وترتيبات الزواج الثاني بهدوء وتوازن أسري.', quarter: 4, week: 44, weekLabel: '44–45', start: '2027-11-01', end: '2027-11-14' },
    { title: 'تثبيت العادات التي نجحت طوال العام وتخفيف أي أعباء جانبية.', quarter: 4, week: 46, weekLabel: '46–47', start: '2027-11-15', end: '2027-11-30' },
    { title: 'الجرد السنوي الشامل للمحل وتقييم العاملين ومكافأتهم على الأداء.', quarter: 4, week: 48, weekLabel: '48–49', start: '2027-12-01', end: '2027-12-15' },
    { title: 'إتمام مشروع الزواج، وتقييم حصاد 2027، ورسم ملامح 2028م.', quarter: 4, week: 50, weekLabel: '50–52', start: '2027-12-16', end: '2027-12-31' }
  ],

  /** الجدول الأسبوعي: لكل يوم 4 فترات (صباح، دوام، مساء، قبل النوم). dayIndex 0 = السبت */
  SCHEDULE: [
    { day: 'السبت', isFriday: false, texts: ['صلاة الفجر، الأوراد، ثم 20–30 د قراءة مستمرة', 'بيع وتصليح + تسجيل كل عملية في تطبيق السلع', 'رياضة خفيفة (20 د)، ثم وقت عائلي', 'تجهيز الغد ونوم مبكر'] },
    { day: 'الأحد', isFriday: false, texts: ['صلاة الفجر، الأوراد، ثم 20–30 د قراءة مستمرة', 'بيع وتصليح + متابعة أوراق السياقة والزواج صباحًا', 'مراجعة مبيعات اليوم في التطبيق (15 د)، ثم راحة', 'إغلاق الشاشات ونوم منتظم'] },
    { day: 'الاثنين', isFriday: false, texts: ['صلاة الفجر، الأوراد، ثم 20–30 د قراءة مستمرة', 'بيع وتصليح + ترتيب رفوف الإكسسوارات في الهدوء', 'رياضة خفيفة (20 د)، ثم استرخاء بدني', 'محاسبة سريعة ونوم'] },
    { day: 'الثلاثاء', isFriday: false, texts: ['صلاة الفجر، الأوراد، ثم 20–30 د قراءة مستمرة', 'بيع وتصليح + مراجعة قطع غيار الصيانة', 'قراءة حرة أو لغة خفيفة (من Q2)، ثم أسرة', 'إغلاق الشاشات ونوم منتظم'] },
    { day: 'الأربعاء', isFriday: false, texts: ['صلاة الفجر، الأوراد، ثم 20–30 د قراءة مستمرة', 'بيع وتصليح + تسجيل المبيعات والطلبات الناقصة', 'رياضة خفيفة (20 د)، ثم راحة ذهنية تامة', 'تخفيف المنبهات ونوم مبكر'] },
    { day: 'الخميس', isFriday: false, texts: ['صلاة الفجر، الأوراد، ثم 20–30 د قراءة مستمرة', 'بيع وتصليح + جرد أسبوعي لأكثر السلع مبيعًا', 'رياضة خفيفة أو نشاط اجتماعي مباح', 'مرونة لطيفة ليلة الجمعة'] },
    { day: 'الجمعة', isFriday: true, texts: ['أذكار، سورة الكهف، وتهيؤ لصلاة الجمعة', 'صلاة الجمعة، غداء عائلي، وصلة رحم، وراحة تامة', 'مشي أو رياضة مفتوحة + تخطيط الأسبوع (20 د)', 'نوم مبكر لاستقبال السبت'] }
  ],

  HABITS: [
    { title: 'الفجر والأوراد', description: 'صلاة الفجر والأوراد في وقتها' },
    { title: 'القراءة والمشروع العلمي', description: '20–45 دقيقة قراءة أو مشروع علمي (حسب الربع)' },
    { title: 'تطبيق المحل وتسجيل العمليات', description: 'تسجيل كل عملية بيع أو تصليح فورًا في التطبيق' },
    { title: 'الرياضة الخفيفة', description: '20 دقيقة رياضة خفيفة أو مشي' },
    { title: 'النوم المبكر', description: 'إغلاق الشاشات والنوم قبل 11:00 م' }
  ]
};

function scheduleDescription(period, isFriday) {
  switch (period) {
    case 'صباح': return isFriday ? 'تهيؤ لصلاة الجمعة والأذكار' : 'كتلة ثابتة: الفجر + الأوراد + قراءة 20–30 د';
    case 'دوام': return isFriday ? 'يوم الجمعة: لا دوام للمحل' : 'دوام المحل 8:00 ص – 8:00 م (يشمل ساعة غداء ونافذة مرنة 30 د)';
    case 'مساء': return 'الفترة المرنة (8:30 – 10:00 م)';
    default: return 'كتلة ثابتة قبل النوم (10:30 م)';
  }
}

export function buildSchedule(now = Date.now()) {
  const out = [];
  let id = 1;
  SeedData.SCHEDULE.forEach((day, dayIndex) => {
    day.texts.forEach((text, i) => {
      const period = PERIODS[i];
      const [startMin, endMin] = PERIOD_TIMES[period];
      // الكتل الثابتة محمية: الصباح (الفجر والأوراد والقراءة) وقبل النوم، أما الجمعة فإطارها مختلف.
      const fixed = (period === 'صباح' || period === 'قبل النوم') && !day.isFriday;
      out.push({
        id: id++, dayIndex, period, title: text, description: scheduleDescription(period, day.isFriday),
        startMin, endMin, repeatType: 'أسبوعي', isActive: true, isFixed: fixed, isCustom: false,
        sortOrder: i + 1, createdAt: now
      });
    });
  });
  return out;
}

/** الحالة الأولية: الخطة الأصلية فقط (بدون أي بيانات مالية أو أعمال وهمية). */
export function createInitialState(now = Date.now(), todayEpoch = Dates.todayEpoch()) {
  const year = SeedData.PLAN_YEAR;
  let id = 1;
  const goals = [];
  for (const g of SeedData.ANNUAL_GOALS) {
    goals.push({
      id: id++, title: g.title, field: g.field, quarter: 0, month: null, year,
      startDate: toEpochDay(year, 1, 1), endDate: toEpochDay(year, 12, 31),
      priority: g.priority, status: 'لم يبدأ', progress: 0, notes: SeedData.ANNUAL_NOTE,
      isOriginal: true, originalLabel: g.label, createdAt: now + goals.length
    });
  }
  for (const g of SeedData.MONTHLY_GOALS) {
    const m = g.month || 1;
    goals.push({
      id: id++, title: g.title, field: g.field, quarter: g.quarter, month: m, year,
      startDate: toEpochDay(year, m, 1), endDate: toEpochDay(year, m, new Date(Date.UTC(year, m, 0)).getUTCDate()),
      priority: g.priority, status: 'لم يبدأ', progress: 0, notes: g.notes || '',
      isOriginal: true, originalLabel: g.label, createdAt: now + 100 + goals.length
    });
  }

  const tasks = SeedData.WEEKLY_TASKS.map((t, i) => {
    const startDate = parseISODate(t.start);
    const dueDate = parseISODate(t.end);
    const month = fromEpochDay(startDate).m;
    return {
      id: i + 1, title: t.title, description: '', goalId: null, year, quarter: t.quarter,
      week: t.week, weekLabel: t.weekLabel, startDate, dueDate, period: 'غير محدد', priority: 2,
      status: 'لم يبدأ', isFixed: false, progress: 0,
      notes: `الفترة الأصلية: ${t.start} ← ${t.end} — الأسبوع ${t.weekLabel} (${MONTHS[month - 1]} ${year})`,
      originalStart: startDate, originalDue: dueDate, postponeCount: 0, isOriginal: true, source: 'seed',
      sortOrder: i, createdAt: now + 200 + i
    };
  });

  const schedule = buildSchedule(now);
  const habits = SeedData.HABITS.map((h, i) => ({
    id: i + 1, title: h.title, description: h.description, isActive: true, isFixed: i !== 2, sortOrder: i, createdAt: now
  }));
  const categories = DEFAULT_EXPENSE_CATEGORIES.map((name, i) => ({
    id: i + 1, name, isDefault: true, isArchived: false, sortOrder: i
  }));

  return {
    schema: 1,
    seededAt: now,
    goals,
    tasks,
    postponeLogs: [],
    schedule,
    habits,
    habitLogs: [],
    categories,
    transactions: [],
    debts: [],
    debtPayments: [],
    products: [],
    shopOperations: [],
    emergencies: [],
    notes: [],
    reviews: [],
    monthNotes: [],
    audit: [{
      id: 1, entityType: 'النظام', entityId: 0, action: 'تهيئة', createdAt: now,
      details: 'تم استيراد الخطة الأصلية 2027 من الملفين المرفقين: 4 أهداف سنوية، 36 أولوية شهرية، 30 مهمة أسبوعية، 28 فترة أسبوعية، 5 عادات، 15 تصنيف مصروف. لا توجد أي بيانات مالية أو أعمال وهمية.'
    }],
    settings: {
      themeMode: 'system',
      year,
      safetyValve: 'مساء الخميس',
      budgetEnabled: false,
      budgetAmountCents: 0,
      budgetAlertPercent: 80,
      reviewTimeMin: 21 * 60 + 30,
      debtAlertDays: 3,
      numeralStyle: 'latin',
      hijriEnabled: true,
      notificationsEnabled: false,
      notifyTimeMin: 20 * 60
    }
  };
}
