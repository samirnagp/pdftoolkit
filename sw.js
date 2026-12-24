/* EasyPDF service worker: offline shell, share target, push/sync hooks */
const CACHE = "easypdf-v15";
const SHARE = "pdfkit-share";
const SHELL = [
  './',
  './assets/config.js',
  './assets/consent.css',
  './assets/consent.js',
  './assets/easypdf.css',
  './assets/easypdf.js',
  './assets/editor.js',
  './assets/icons.js',
  './assets/logo.js',
  './assets/logo.png',
  './assets/new-tools.js',
  './assets/site-enhancements.js',
  './assets/site.js',
  './assets/style.css',
  './assets/homepage.css',
  './assets/tool-content.css',
  './assets/tools.js',
  './assets/vendor/pdfjs/pdf.min.js',
  './assets/vendor/pdfjs/pdf.worker.min.js',
  './assets/vendor/pdfjs/standard_fonts/FoxitDingbats.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitFixed.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitSerif.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb',
  './assets/vendor/pdfjs/standard_fonts/FoxitSymbol.pfb',
  './assets/vendor/pdfjs/standard_fonts/LICENSE_FOXIT',
  './assets/vendor/pdfjs/standard_fonts/LICENSE_LIBERATION',
  './assets/vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf',
  './assets/vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf',
  './assets/vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf',
  './assets/vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
  './favicon.ico',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon-96.png',
  './compress-pdf/',
  './edit-pdf/',
  './excel-to-pdf/',
  './html-to-pdf/',
  './images-to-pdf/',
  './merge-pdf/',
  './ocr-pdf/',
  './pdf-to-excel/',
  './pdf-to-jpg/',
  './pdf-to-word/',
  './powerpoint-to-pdf/',
  './protect-pdf/',
  './repair-pdf/',
  './rotate-pdf/',
  './scan-to-pdf/',
  './split-pdf/',
  './unlock-pdf/',
  './word-to-excel/',
  './word-to-pdf/',
  './index.html',
  './manifest.webmanifest',
  './offline.html',
  './privacy.html',
  './pwa.js'
];

self.addEventListener("install", e => {
  // Cache each file separately so one missing file never blocks installation
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(SHELL.map(u => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => /^easypdf-v\d+$/.test(k) && k !== CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const r = e.request;
  const u = new URL(r.url);

  // Web Share Target: files shared to the app from other apps
  if (r.method === "POST" && u.pathname.endsWith("/share-target")) {
    e.respondWith((async () => {
      const files = (await r.formData()).getAll("files").filter(f => f && f.name);
      const c = await caches.open(SHARE);
      for (const k of await c.keys()) await c.delete(k);
      let i = 0;
      for (const f of files) {
        await c.put(new Request(self.registration.scope + "__shared/" + i++),
          new Response(f, { headers: { "Content-Type": f.type, "X-Name": encodeURIComponent(f.name) } }));
      }
      return Response.redirect(new URL("./?shared=" + i, self.registration.scope).href, 303);
    })());
    return;
  }

  if (r.method !== "GET") return;   // uploads to the backend API are never touched
  if (u.origin !== location.origin && u.hostname !== "cdnjs.cloudflare.com") return;

  // Network first, cache fallback, offline page for navigations
  e.respondWith(
    fetch(r).then(res => {
      if (res.ok || res.type === "opaque") {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(r, copy));
      }
      return res;
    }).catch(async () => {
      const hit = await caches.match(r, { ignoreSearch: true });
      if (hit) return hit;
      if (r.mode === "navigate") return (await caches.match("./index.html")) || caches.match("./offline.html");
      return Response.error();
    })
  );
});

/* ---- Optional hooks. They do nothing until you add a push server or register a sync. ---- */
self.addEventListener("push", e => {
  const d = e.data ? e.data.json() : { title: "EasyPDF", body: "You have an update." };
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: "icons/icon-192.png", badge: "icons/icon-96.png" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.openWindow("./"));
});
self.addEventListener("sync", () => { /* background sync placeholder */ });
self.addEventListener("periodicsync", e => {
  if (e.tag === "refresh-shell") e.waitUntil(caches.open(CACHE).then(c => c.add("./index.html")));
});
