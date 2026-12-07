/* رفيقة الحفظ — يحفظ ملفات التطبيق على الجهاز ليعمل بدون إنترنت */
const VERSION = 'rafiqa-v11';          // ملفات التطبيق (تتجدد مع كل تحديث)
const DATA = 'rafiqa-data-v1';        // نصوص صفحات المصحف والتفسير (ثابتة)
const FONTS = 'rafiqa-fonts';         // خطوط الصفحات (تُحفظ عند أول فتح لكل صفحة)

const APP_FILES = [
  './', 'index.html', 'css/app.css',
  'js/db.js', 'js/plan.js', 'js/mushaf.js', 'js/cloud.js', 'js/teacher.js', 'js/account.js', 'js/screens.js', 'data/index.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'
];
const DATA_FILES = [];
for (let j = 1; j <= 30; j++) DATA_FILES.push(`data/q/${String(j).padStart(2, '0')}.json`);
const BASE_FONTS = ['fonts/p1.woff2', 'fonts/sura_names.woff2', 'fonts/hafs.woff2'];

const fresh = (f) => new Request(f, { cache: 'no-cache' });

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(VERSION)).addAll(APP_FILES.map(fresh));
    const d = await caches.open(DATA);
    const have = new Set((await d.keys()).map((r) => new URL(r.url).pathname.split('/').pop()));
    await d.addAll(DATA_FILES.filter((f) => !have.has(f.split('/').pop())).map(fresh));
    const f = await caches.open(FONTS);
    for (const u of BASE_FONTS) if (!(await f.match(u))) await f.add(u);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rafiqa-v') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname;

  // الخطوط والبيانات لا تتغير: من الذاكرة أولاً، وإذا لم توجد تُنزّل وتُحفظ
  if (path.includes('/fonts/') || path.includes('/data/q/')) {
    const cacheName = path.includes('/fonts/') ? FONTS : DATA;
    e.respondWith((async () => {
      const c = await caches.open(cacheName);
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    })());
    return;
  }

  // ملفات التطبيق: من الإنترنت إن وُجد (لتصل التحديثات)، وإلا من الذاكرة
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
