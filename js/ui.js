// ui.js — أدوات واجهة صغيرة (بدون أي إطار عمل): تهريب النصوص، الأيقونات، النوافذ، التنبيهات.

/** يهرّب نص المستخدم قبل إدخاله في HTML */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** يحوّل قيمة إلى خاصية HTML آمنة */
export function attr(value) {
  return esc(value);
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  tasks: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 5.5 1.2 1.2L7 4.5M3.5 11.5l1.2 1.2L7 10.5M3.5 17.5l1.2 1.2L7 16.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  money: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><path d="M2.5 10.5h19"/><circle cx="17" cy="15" r="1.4"/><path d="M6 15h4"/>',
  more: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 13 4 4L19 7"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/><path d="M10 11v5M14 11v5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6.5 2.5 7 2.5 8.5H3.5C3.5 16 6 15.5 6 9z"/><path d="M10 21h4"/>',
  shop: '<path d="M4 9.5 6 4h12l2 5.5"/><path d="M4 9.5V20h16V9.5"/><path d="M9 20v-5.5h6V20"/><path d="M4 9.5h16"/>',
  heart: '<path d="M12 21s-8-4.6-8-10.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 3.6C20 16.4 12 21 12 21z"/>',
  debt: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M8.8 9.5h4.4a2 2 0 0 1 0 4H9.4"/>',
  notes: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5 5l2.1 2.1M16.9 16.9 19 19M19 5l-2.1 2.1M7.1 16.9 5 19"/>',
  download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
  install: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3M10 18h4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10h14V9M10 13h4"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4.5h4.5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5z"/>',
  alarm: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M5 3.5 2.5 6M19 3.5 21.5 6"/>',
  location: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>',
  moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z"/>',
  lock: '<rect x="4.5" y="10" width="15" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  warning: '<path d="M12 3 2 20h20z"/><path d="M12 9v5M12 17h.01"/>',
  backup: '<path d="M4 15v4.5h16V15"/><path d="M12 3v12M7 10l5 5 5-5"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 15h12v6H6z"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20"/>',
  flame: '<path d="M12 22c4 0 7-2.6 7-6.5 0-3-2-5.5-3.5-7C14 6.5 13 4.5 13 2c-3 2.5-4 5-4 7 0 1.2.4 2 .4 2S7 9.5 6 8c-.6 1.5-1 3-1 4.5C5 19.4 8 22 12 22z"/>',
  graduation: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5M22 9v6"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5"/>',
  mosque: '<path d="M4 21v-7.5C4 10 12 7.5 12 3c0 4.5 8 7 8 10.5V21"/><path d="M2 21h20M9 21v-4a3 3 0 0 1 6 0v4"/>',
  wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><path d="M16 13h.01"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L3 9"/><path d="M3 4v5h5M4 13a8 8 0 0 0 14.5 4.5L21 15"/><path d="M21 20v-5h-5"/>'
};

/** أيقونة SVG سطرية */
export function icon(name, cls = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// ------------------------------ التنبيهات ------------------------------
export function toast(message, kind = '') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  // نُبقي التنبيهات قصيرة: لا أكثر من ثلاثة، وكل واحد يختفي بنفسه
  while (root.children.length >= 3) root.firstElementChild.remove();
  const div = document.createElement('div');
  div.className = `toast ${kind}`;
  div.textContent = message;
  root.appendChild(div);
  setTimeout(() => {
    div.style.opacity = '0';
    div.style.transition = 'opacity .2s';
    setTimeout(() => div.remove(), 220);
  }, 2600);
}

// ------------------------------ النوافذ ------------------------------
/** يفتح نافذة سفلية. bodyHtml يُدرج كما هو (على المستدعي تهريب النصوص). */
export function openSheet({ title, body, footer = '', wide = false }) {
  closeSheet();
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  if (wide) dialog.style.maxWidth = '720px';
  dialog.innerHTML = `
    <div class="sheet-head">
      <h2>${esc(title)}</h2>
      <button type="button" class="icon-btn" data-sheet-close aria-label="إغلاق">${icon('close')}</button>
    </div>
    <div class="sheet-body">${body}</div>
    ${footer ? `<div class="sheet-footer">${footer}</div>` : ''}
  `;
  document.body.appendChild(dialog);
  dialog.addEventListener('click', e => {
    if (e.target.closest('[data-sheet-close]')) closeSheet();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  document.body.classList.add('sheet-open');
  const first = dialog.querySelector('input:not([type=hidden]), select, textarea');
  return dialog;
}

export function closeSheet() {
  const open = document.querySelectorAll('dialog.sheet[open]');
  open.forEach(d => d.close());
  document.body.classList.remove('sheet-open');
}

/** نافذة تأكيد تعيد Promise<boolean> */
export function confirmSheet({ title = 'تأكيد', message = '', confirmText = 'تأكيد', cancelText = 'إلغاء', danger = false }) {
  return new Promise(resolve => {
    const dialog = openSheet({
      title,
      body: `<p class="confirm-text">${esc(message)}</p>`,
      footer: `
        <button type="button" class="btn ghost" data-cancel>${esc(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'danger' : ''}" data-ok>${esc(confirmText)}</button>`
    });
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      dialog.close();
      resolve(value);
    };
    dialog.querySelector('[data-ok]').addEventListener('click', () => finish(true));
    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    dialog.addEventListener('close', () => finish(false));
  });
}

// ------------------------------ عناصر مشتركة ------------------------------
export function badge(text, tone = '') {
  return `<span class="badge ${tone}">${esc(text)}</span>`;
}

export function progressBar(pct, tone = '') {
  const p = Math.max(0, Math.min(100, Math.round(pct || 0)));
  return `<div class="progress ${tone}" role="progressbar" aria-label="نسبة التقدم" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p}%"></span></div>`;
}

export function emptyState({ iconName = 'info', text = 'لا توجد بيانات بعد', action = '' }) {
  return `<div class="empty">
    <div class="empty-icon">${icon(iconName)}</div>
    <p>${esc(text)}</p>
    ${action}
  </div>`;
}

/** يبني خيارات <option> */
export function options(values, selected, { blank = null } = {}) {
  let html = blank != null ? `<option value="">${esc(blank)}</option>` : '';
  for (const v of values) {
    const value = typeof v === 'object' ? v.value : v;
    const label = typeof v === 'object' ? v.label : v;
    html += `<option value="${attr(value)}" ${String(value) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
  }
  return html;
}

export function statusTone(status) {
  switch (status) {
    case 'مكتمل':
    case 'منجز':
    case 'مسدد بالكامل':
      return 'green';
    case 'متأخر':
    case 'ملغى':
      return 'red';
    case 'قيد التنفيذ':
    case 'مؤجل':
    case 'مسدد جزئيًا':
    case 'يحتاج إعادة جدولة':
      return 'orange';
    default:
      return 'gray';
  }
}
