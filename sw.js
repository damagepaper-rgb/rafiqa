/* رفيقة الحفظ — يحفظ ملفات التطبيق على الجهاز ليعمل بدون إنترنت */
const VERSION = 'rafiqa-v3';
const FILES = [
  './', 'index.html', 'css/app.css', 'js/app.js', 'data/juz30.js', 'data/tafsir.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/p1.woff2', 'fonts/sura_names.woff2', 'fonts/hafs.woff2'
];
for (let p = 582; p <= 604; p++) FILES.push(`fonts/p${p}.woff2`, `fonts/t${p}.woff2`);

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting())
  );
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
  // الخطوط لا تتغير: من الذاكرة أولاً
  if (url.pathname.includes('/fonts/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
    return;
  }
  // باقي الملفات: من الإنترنت إن وُجد (لتصل التحديثات)، وإلا من الذاكرة
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
