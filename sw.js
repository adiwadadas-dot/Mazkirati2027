// sw.js — عامل الخدمة: يخزّن واجهة التطبيق ويعمل دون اتصال بعد أول فتح.
// ملاحظة: ملف APK الكبير لا يُخزّن مسبقًا.
const VERSION = '1.2.1';
const CACHE = `mazkirati-${VERSION}`;

const PRECACHE = [
  './index.html',
  './css/styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/core.js',
  './js/seed.js',
  './js/calc.js',
  './js/store.js',
  './js/ui.js',
  './js/notify.js',
  './js/crypto.js',
  './js/lock.js',
  './js/sync.js',
  './js/print.js',
  './js/backup.js',
  './fonts/tajawal-regular.ttf',
  './fonts/tajawal-medium.ttf',
  './fonts/tajawal-bold.ttf',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ------------------------------ الإشعارات ------------------------------
// عند النقر على إشعار: نركّز نافذة التطبيق إن كانت مفتوحة، وإلا نفتحها.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || './', self.location.href).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

// مزامنة دورية (إن دعمها المتصفح بعد تثبيت التطبيق): تذكير باليوم الحالي.
self.addEventListener('periodicsync', event => {
  if (event.tag === 'mazkirati-reminders') event.waitUntil(showDailyReminder());
});

async function showDailyReminder() {
  try {
    if (self.Notification && self.Notification.permission !== 'granted') return;
    const cache = await caches.open('mazkirati-reminders');
    const res = await cache.match('./reminders.json');
    if (!res) return;
    const data = await res.json();
    const now = new Date();
    const todayE = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    const absMin = todayE * 1440 + now.getHours() * 60 + now.getMinutes();
    let last = {};
    const marker = await cache.match('./last-shown.json');
    if (marker) {
      try { last = (await marker.json()) || {}; } catch (e) { last = {}; }
    }
    if (!last.timed || typeof last.timed !== 'object') last.timed = {};
    let dirty = false;

    // 1) التذكير اليومي المجمّع
    if (last.day !== todayE) {
      const items = (data.items || []).filter(i => i.date === todayE);
      if (items.length) {
        const body = items.slice(0, 4).map(i => `${i.kind}: ${i.title}`).join(' • ');
        await self.registration.showNotification(`تذكير مذكرتي 2027 (${items.length})`, {
          body, tag: 'mazkirati-daily', lang: 'ar', dir: 'rtl',
          icon: './icons/icon-192.png', badge: './icons/favicon-32.png', data: { url: './#/home' }
        });
        last.day = todayE;
        dirty = true;
      }
    }

    // 2) التذكيرات الموقوتة التي حان وقتها منذ آخر مزامنة (خلال آخر 6 ساعات)
    const dueTimed = (data.timed || []).filter(x => x && typeof x.at === 'number' && x.at <= absMin && x.at >= absMin - 360 && !last.timed[x.key]);
    for (const x of dueTimed.slice(0, 5)) {
      await self.registration.showNotification(x.title || 'تذكير مذكرتي 2027', {
        body: x.body || '', tag: String(x.key || 'timed').replace(/[^a-z0-9-]/gi, '-'), lang: 'ar', dir: 'rtl',
        icon: './icons/icon-192.png', badge: './icons/favicon-32.png', data: { url: x.url || './#/home' }
      });
      last.timed[x.key] = absMin;
      dirty = true;
    }
    if (dirty) await cache.put('./last-shown.json', new Response(JSON.stringify(last)));
  } catch (e) {
    // لا شيء: التذكير الخلفي ميزة إضافية حسب دعم المتصفح
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // الملفات الكبيرة (APK) تُجلب من الشبكة دائمًا
  if (url.pathname.includes('/download/')) return;

  // طلبات التنقل: الشبكة أولًا ثم صفحة التطبيق المخزنة
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // الأصول الثابتة: التخزين أولًا ثم الشبكة مع تحديث التخزين
  event.respondWith(
    caches.match(request).then(hit => {
      if (hit) return hit;
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
