/* EasyPDF service worker: lightweight app shell, on-demand tool caching and offline support.
   Bump CACHE whenever an unversioned static asset or app-shell file changes. */
const CACHE = "easypdf-v21";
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
const LEGACY_PDFLIB_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
const LOCAL_PDFLIB_URL = new URL("./assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1", SCOPE_URL).href;

async function putIfCacheable(cache, request, response) {
  if (response && (response.ok || response.type === "opaque")) {
    try {
      await cache.put(request, response.clone());
    } catch (error) {
      // Cache Storage is best-effort; preserve the successful network response.
    }
  }
  return response;
}

async function networkFirst(request) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
  } catch (error) {
    // Continue to the network when Cache Storage is unavailable.
  }

  try {
    const response = await fetch(request);
    return cache ? await putIfCacheable(cache, request, response) : response;
  } catch (error) {
    if (cache) {
      try {
        const hit = await cache.match(request, { ignoreSearch: true });
        if (hit) return hit;
      } catch (cacheError) {
        // Preserve the original network failure.
      }
    }
    throw error;
  }
}

async function navigationResponse(request) {
  try {
    return await networkFirst(request);
  } catch (error) {
    try {
      const cache = await caches.open(CACHE);
      const visitedPage = await cache.match(request, { ignoreSearch: true });
      if (visitedPage) return visitedPage;

      // A page that has never been visited offline falls back to the app shell.
      return (await cache.match(HOME_URL)) ||
        (await cache.match(INDEX_URL)) ||
        (await cache.match(OFFLINE_URL)) ||
        Response.error();
    } catch (cacheError) {
      // Cache Storage may also be unavailable; do not reject the fetch event.
      return Response.error();
    }
  }
}

async function cacheFirst(request) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
  } catch (error) {
    // Fall back to the network when Cache Storage cannot be read.
    cache = null;
  }

  try {
    const response = await fetch(request);
    return cache ? await putIfCacheable(cache, request, response) : response;
  } catch (networkError) {
    // Previous releases cached assets without their current version query strings.
    // Reuse a migrated entry only when the network cannot supply the requested URL.
    if (cache) {
      try {
        const legacy = await cache.match(request, { ignoreSearch: true });
        if (legacy) return legacy;
      } catch (cacheError) {
        // Preserve the original network failure.
      }
    }
    throw networkError;
  }
}

function staleWhileRevalidate(request, event) {
  const cachedPromise = caches.open(CACHE)
    .then(cache => cache.match(request))
    .catch(() => null);

  // Fetch independently of Cache Storage so cache failures cannot block the request.
  const refreshPromise = fetch(request)
    .then(async response => {
      if (response && (response.ok || response.type === "opaque")) {
        try {
          const cache = await caches.open(CACHE);
          await putIfCacheable(cache, request, response);
        } catch (error) {
          // Keep the network response even when caching is unavailable.
        }
      }
      return response;
    })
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

function isWithinScope(url) {
  const scope = new URL(SCOPE_URL);
  const scopePath = scope.pathname.endsWith("/")
    ? scope.pathname
    : scope.pathname + "/";

  return url.origin === scope.origin &&
    (url.pathname === scope.pathname || url.pathname.startsWith(scopePath));
}

/*
 * Keep previously cached same-origin pages and dependencies, including scripts,
 * stylesheets, fonts and PDF.js. New config.js is supplied by the v21 shell;
 * the old service-worker script must never be copied into the new cache.
 */
function isLegacyPdfLibRequest(request) {
  const url = new URL(request.url);
  return url.origin === "https://cdnjs.cloudflare.com" &&
    url.pathname === "/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
}

function migrationTargetFor(request) {
  const url = new URL(request.url);
  if (
    url.origin === location.origin &&
    isWithinScope(url) &&
    !isFreshConfigOrServiceWorker(url)
  ) {
    return request;
  }

  // v15 cached this exact CDN file for Edit PDF and browser-side tools.
  // Re-home it under the current same-origin, versioned asset URL.
  if (isLegacyPdfLibRequest(request)) {
    return new Request(LOCAL_PDFLIB_URL);
  }
  return null;
}

function isLegacyPdfLibScript(request) {
  const url = new URL(request.url);
  if (url.origin !== location.origin) return false;
  return url.pathname === new URL("assets/editor.js", SCOPE_URL).pathname ||
    url.pathname === new URL("assets/easypdf.js", SCOPE_URL).pathname;
}

async function rewriteLegacyPdfLibReference(request, response) {
  if (!isLegacyPdfLibScript(request)) return response;

  let source;
  try {
    source = await response.clone().text();
  } catch (error) {
    return response;
  }
  if (!source.includes(LEGACY_PDFLIB_URL)) return response;

  // Old v15 scripts are kept for offline compatibility. Rewrite only this
  // exact pinned dependency so they use the migrated same-origin bundle.
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.delete("last-modified");
  const rewritten = source.split(LEGACY_PDFLIB_URL).join(LOCAL_PDFLIB_URL);
  return new Response(rewritten, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function migrateOldCachesBatch() {
  const MAX_PROCESSED_ENTRIES = 200;
  let migrated = 0;
  let processed = 0;
  let current;
  let keys;

  try {
    current = await caches.open(CACHE);
    keys = await caches.keys();
  } catch (error) {
    return { migrated, complete: false, reason: "storage" };
  }

  for (const key of keys) {
    if (!/^easypdf-v\d+$/.test(key) || key === CACHE) continue;

    let previous;
    let requests;
    try {
      previous = await caches.open(key);
      requests = await previous.keys();
    } catch (error) {
      return { migrated, complete: false, reason: "storage" };
    }

    requests.sort((a, b) => {
      const aUrl = new URL(a.url);
      const bUrl = new URL(b.url);
      const aIsPage = a.mode === "navigate" || a.destination === "document" ||
        aUrl.pathname.endsWith(".html") || aUrl.pathname.endsWith("/");
      const bIsPage = b.mode === "navigate" || b.destination === "document" ||
        bUrl.pathname.endsWith(".html") || bUrl.pathname.endsWith("/");
      return Number(bIsPage) - Number(aIsPage);
    });

    for (const request of requests) {
      const destinationRequest = migrationTargetFor(request);
      if (!destinationRequest) continue;
      if (processed >= MAX_PROCESSED_ENTRIES) {
        return { migrated, complete: false, reason: "limit" };
      }
      processed++;

      let response;
      try {
        if (await current.match(destinationRequest)) {
          // A previous batch copied the destination; finish old-cache cleanup.
          await previous.delete(request);
          continue;
        }
        response = await previous.match(request);
      } catch (error) {
        return { migrated, complete: false, reason: "storage" };
      }
      if (!response) continue;

      try {
        const compatibleResponse = await rewriteLegacyPdfLibReference(request, response);
        await current.put(destinationRequest, compatibleResponse.clone());
      } catch (error) {
        // Preserve the source if writing the destination fails.
        return { migrated, complete: false, reason: "storage" };
      }

      try {
        await previous.delete(request);
      } catch (error) {
        // The destination is safe; preserve the source if cleanup fails.
        return { migrated, complete: false, reason: "storage" };
      }
      migrated++;
    }

    try {
      await caches.delete(key);
    } catch (error) {
      return { migrated, complete: false, reason: "storage" };
    }
  }

  return { migrated, complete: true };
}

const MAX_STORAGE_RETRIES = 3;
const MIGRATION_RETRY_DELAY_MS = 100;

async function migrateOldCaches() {
  let migrated = 0;
  let storageRetries = 0;

  while (true) {
    const result = await migrateOldCachesBatch();
    migrated += result.migrated;

    if (result.complete) return { migrated, complete: true };

    if (result.reason === "limit") {
      // Each batch is bounded; yield, then continue under this same worker version.
      storageRetries = 0;
      await new Promise(resolve => setTimeout(resolve, 0));
      continue;
    }

    storageRetries++;
    if (storageRetries > MAX_STORAGE_RETRIES) {
      console.warn("EasyPDF cache migration paused after storage errors; old entries were preserved.");
      return { migrated, complete: false, reason: "storage" };
    }

    // Copy-before-delete makes retry safe after partial Cache Storage operations.
    await new Promise(resolve =>
      setTimeout(resolve, MIGRATION_RETRY_DELAY_MS * storageRetries)
    );
  }
}

// Share one migration promise across activation and messages from open tabs.
let cacheMigrationPromise = null;
function runCacheMigration() {
  if (!cacheMigrationPromise) {
    cacheMigrationPromise = migrateOldCaches().finally(() => {
      cacheMigrationPromise = null;
    });
  }
  return cacheMigrationPromise;
}

self.addEventListener("install", event => {
  // A failed optional shell request must not prevent the worker from installing.
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(SHELL.map(url => cache.add(url))))
      .catch(error => {
        console.warn("EasyPDF shell caching unavailable; continuing installation.", error);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    runCacheMigration()
      .catch(error => {
        console.warn("EasyPDF cache migration failed; preserving old caches.", error);
        return { migrated: 0, complete: false };
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (!event.data || event.data.type !== "EASYPDF_RETRY_CACHE_MIGRATION") return;
  event.waitUntil(runCacheMigration().catch(error => {
    console.warn("EasyPDF cache migration retry failed; old caches were preserved.", error);
  }));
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
