// print.js — بناء مستند طباعة/PDF نظيف من واجهة التطبيق (دوال نقية قابلة للاختبار).

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const PRINT_EXTRA_CSS = `
  @page { size: A4; margin: 14mm 12mm; }
  html, body { background: #fff !important; color: #111 !important; }
  body { font-family: Tajawal, "Segoe UI", Tahoma, sans-serif; direction: rtl; padding: 0 !important; margin: 0 !important; }
  .print-doc { max-width: 900px; margin: 0 auto; padding: 8px 4px; }
  .print-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 2px solid #0B3D2E; padding-bottom: 8px; margin-bottom: 12px; }
  .print-head h1 { font-size: 18pt; margin: 0; color: #0B3D2E; }
  .print-head .sub { font-size: 10pt; color: #444; margin-top: 2px; }
  .print-head .meta { font-size: 9pt; color: #555; text-align: left; white-space: nowrap; }
  .print-foot { margin-top: 14px; padding-top: 6px; border-top: 1px solid #bbb; font-size: 8.5pt; color: #666; text-align: center; }
  .appbar, .bottom-nav, .fab, #toast-root, .no-print, .head-actions, .chips, .sp-actions, .li-actions,
  .inline-actions, .icon-btn, .btn, .install-banner, .empty .btn, input, select, textarea,
  .field:has(input), .month-nav .icon-btn, .month-nav .btn, .cal-head .icon-btn, .cal-head .btn,
  summary .chev, .segmented, .setting-row .chev { display: none !important; }
  .card { box-shadow: none !important; border: 1px solid #c9d2cc !important; background: #fff !important; color: #111 !important; break-inside: avoid; margin-bottom: 8px !important; }
  .card.hero { background: #0B3D2E !important; color: #fff !important; }
  .card.hero .muted, .card.hero .hero-hijri { color: #d7e6de !important; }
  .card * { color: #111; }
  .card.hero * { color: #fff !important; }
  .muted, .tiny, .small { color: #444 !important; }
  .badge { border: 1px solid #bbb !important; background: #f3f5f4 !important; color: #222 !important; }
  .progress { border: 1px solid #bbb; background: #eee !important; }
  .progress span { background: #0B5D45 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .bar-track { background: #eee !important; }
  .bar-track i { background: #0B5D45 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  details > summary { list-style: none; font-weight: 700; margin-top: 4px; }
  #view details[open] > *:not(summary) { display: block !important; }
  .schedule-day { border-bottom: 1px solid #ddd; padding: 4px 0; }
  .sched-period { display: flex; gap: 8px; border-bottom: 1px dashed #ddd; padding: 3px 0; }
  .sp-time { min-width: 84px; font-size: 9pt; color: #333; }
  .cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
  .cal-day { border: 1px solid #ddd !important; min-height: 38px; background: #fff !important; }
  .cal-day .cd-h { color: #666 !important; }
  #view { padding: 0 !important; }
`;

/** يبني مستند HTML كامل للطباعة. bodyHtml يُدرج كما هو (ناتج واجهة التطبيق بعد تهريب نصوصه). */
export function buildPrintDocument({ title, subtitle = '', bodyHtml = '', cssHref = '', cssText = '', generatedAtLabel = '' }) {
  const safeCss = String(cssText || '').replace(/<\/style/gi, '<\\/style');
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
${cssHref ? `<link rel="stylesheet" href="${esc(cssHref)}">` : ''}
${safeCss ? `<style>${safeCss}</style>` : ''}
<style>${PRINT_EXTRA_CSS}</style>
</head>
<body>
<div class="print-doc">
  <header class="print-head">
    <div>
      <h1>${esc(title)}</h1>
      ${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ''}
    </div>
    <div class="meta">مذكرتي 2027<br>${esc(generatedAtLabel)}</div>
  </header>
  <main id="view">${bodyHtml}</main>
  <footer class="print-foot">أُنشئ من تطبيق «مذكرتي 2027 – التخلية قبل التحلية» — نسخة محلية دون اتصال</footer>
</div>
</body>
</html>`;
}
