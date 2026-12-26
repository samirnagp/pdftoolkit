/* EasyPDF service worker: lightweight app shell, on-demand tool caching and offline support.
   Bump CACHE whenever an unversioned static asset or app-shell file changes. */
const CACHE = "easypdf-v19";
const SHARE = "pdfkit-share";

/*
 * Keep installation small. The homepage and offline fallback are pre-cached;
 * tool pages and their dependencies are cached as visitors open them.
 * PDF.js, its worker and standard fonts are intentionally NOT in this list.
 */
const SHELL = [
  "./",
  "./index.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./favicon.ico",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-96.png",
  "./assets/style.css",
  "./assets/homepage.css?v=3",
  "./assets/consent.css?v=2",
  "./assets/site.js",
  "./assets/config.js?v=6",
  "./assets/consent.js?v=2",
  "./assets/site-enhancements.js?v=6",
  "./assets/logo.js?v=3",
  "./assets/logo.png",
  "./pwa.js"
];

const STATIC_FILE = /\.(?:css|js|mjs|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|pfb|webmanifest)$/i;
const SCOPE_URL = self.registration.scope;
const HOME_URL = new URL("./", SCOPE_URL).href;
const INDEX_URL = new URL("./index.html", SCOPE_URL).href;
const OFFLINE_URL = new URL("./offline.html", SCOPE_URL).href;

async function putIfCacheable(cache, request, response) {
  if (response && (response.ok || response.type === "opaque")) {
    await cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    return await putIfCacheable(cache, request, response);
  } catch (error) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    throw error;
  }
}

async function navigationResponse(request) {
  try {
    return await networkFirst(request);
  } catch (error) {
    const cache = await caches.open(CACHE);
    const visitedPage = await cache.match(request, { ignoreSearch: true });
    if (visitedPage) return visitedPage;

    // A page that has never been visited offline falls back to the app shell.
    return (await cache.match(HOME_URL)) ||
      (await cache.match(INDEX_URL)) ||
      (await cache.match(OFFLINE_URL)) ||
      Response.error();
  }
}


async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  return await putIfCacheable(cache, request, response);
}

function staleWhileRevalidate(request, event) {
  const cachePromise = caches.open(CACHE);
  const cachedPromise = cachePromise.then(cache => cache.match(request));
  const refreshPromise = cachePromise
    .then(cache => fetch(request).then(response => putIfCacheable(cache, request, response)))
    .catch(() => null);

  // Register background refresh synchronously during fetch-event dispatch.
  event.waitUntil(refreshPromise.then(() => undefined));

  // Warm cache responds immediately; first use waits for the network.
  return cachedPromise
    .then(cached => cached || refreshPromise)
    .then(response => response || Response.error())
    .catch(() => Response.error());
}

function isFreshConfigOrServiceWorker(url) {
  return url.origin === location.origin &&
    (url.pathname === new URL("assets/config.js", SCOPE_URL).pathname ||
     url.pathname === new URL("sw.js", SCOPE_URL).pathname);
}

function isStaticAsset(url) {
  return url.origin === location.origin && STATIC_FILE.test(url.pathname);
}

function isHeavyPdfEngineAsset(request) {
  const path = new URL(request.url).pathname;
  return path.includes("/assets/vendor/pdfjs/") ||
    path.includes("/assets/vendor/pdjfs/");
}

/*
 * Do not migrate release-sensitive resources from an older cache.
 * They must be fetched from the current deployment.
 */
function isMigrationExcluded(request) {
  const url = new URL(request.url);
  return url.origin !== location.origin ||
    isFreshConfigOrServiceWorker(url) ||
    isHeavyPdfEngineAsset(request) ||
    /\.(?:css|js|mjs)$/i.test(url.pathname);
}

async function migrateOldCaches() {
  const current = await caches.open(CACHE);
  const keys = await caches.keys();
  const MAX_MIGRATED_ENTRIES = 200;
  let migrated = 0;

  for (const key of keys) {
    if (!/^easypdf-v\d+$/.test(key) || key === CACHE) continue;

    const previous = await caches.open(key);
    const requests = await previous.keys();

    requests.sort((a, b) => {
      const aUrl = new URL(a.url);
      const bUrl = new URL(b.url);

      const aIsPage =
        a.mode === "navigate" ||
        a.destination === "document" ||
        aUrl.pathname.endsWith(".html") ||
        aUrl.pathname.endsWith("/");

      const bIsPage =
        b.mode === "navigate" ||
        b.destination === "document" ||
        bUrl.pathname.endsWith(".html") ||
        bUrl.pathname.endsWith("/");

      return Number(bIsPage) - Number(aIsPage);
    });

    let hasUnmigratedEligibleEntries = false;

    for (const request of requests) {
      if (isMigrationExcluded(request)) continue;
      if (await current.match(request)) continue;

      const response = await previous.match(request);
      if (!response) continue;

      if (migrated >= MAX_MIGRATED_ENTRIES) {
        hasUnmigratedEligibleEntries = true;
        break;
      }

      await current.put(request, response);
      migrated++;
    }

    if (hasUnmigratedEligibleEntries) {
      break;
    }

    await caches.delete(key);
  }

  return { migrated };
}

self.addEventListener("install", event => {
  // A failed optional shell request must not prevent the worker from installing.
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(SHELL.map(url => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    migrateOldCaches().then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  // Preserve Web Share Target: store shared files separately from the app shell.
  if (request.method === "POST" && url.pathname.endsWith("/share-target")) {
    event.respondWith((async () => {
      const files = (await request.formData()).getAll("files").filter(file => file && file.name);
      const cache = await caches.open(SHARE);
      for (const key of await cache.keys()) await cache.delete(key);

      let index = 0;
      for (const file of files) {
        await cache.put(
          new Request(SCOPE_URL + "__shared/" + index++),
          new Response(file, {
            headers: {
              "Content-Type": file.type,
              "X-Name": encodeURIComponent(file.name)
            }
          })
        );
      }

      return Response.redirect(new URL("./?shared=" + index, SCOPE_URL).href, 303);
    })());
    return;
  }

  // Never intercept uploads or other non-GET requests (including PDF API jobs).
  if (request.method !== "GET") return;

  // Only intercept same-origin requests. External CDN assets are not cached.
  if (url.origin !== location.origin) return;

  // HTML is network-first so visitors receive page updates; cached visits work offline.
  if (request.mode === "navigate") {
    event.respondWith(navigationResponse(request));
    return;
  }

  // Configuration and the worker script must be checked against the network.
  if (isFreshConfigOrServiceWorker(url)) {
    event.respondWith(networkFirst(request).catch(() => Response.error()));
    return;
  }

  // Static assets enter the cache only when requested. PDF.js, its worker and
  // standard fonts are therefore downloaded only when the editor first needs them.
  if (isStaticAsset(url)) {
    // Versioned URLs and PDF.js use cache-first. Their cache key is stable until
    // a version bump, and large PDF assets must not be fetched on every revisit.
    if (url.searchParams.has("v") || isHeavyPdfEngineAsset(request)) {
      event.respondWith(cacheFirst(request).catch(() => Response.error()));
    } else {
      // Unversioned assets are refreshed in the background to avoid stale copies.
      event.respondWith(staleWhileRevalidate(request, event));
    }
    return;
  }

  // Other same-origin GET requests use network-first with an offline cache fallback.
  event.respondWith(networkFirst(request).catch(() => Response.error()));
});

/* Optional hooks: no push server or background-sync processing is configured. */
self.addEventListener("push", event => {
  const data = event.data ? event.data.json() : { title: "EasyPDF", body: "You have an update." };
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: "icons/icon-192.png",
    badge: "icons/icon-96.png"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(clients.openWindow("./"));
});

self.addEventListener("sync", () => { /* background sync placeholder */ });

self.addEventListener("periodicsync", event => {
  if (event.tag === "refresh-shell") {
    event.waitUntil(
      caches.open(CACHE).then(cache => cache.add(HOME_URL))
    );
  }
});
