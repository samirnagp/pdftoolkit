# Service-worker v15 -> v21 migration and offline regression tests

Purpose: validate migration from the previous main-branch v15 cache, previously cached tool dependencies, more than one 200-entry batch, retries after one-time Cache Storage failures, and offline use of visited tools.

## Automated tests

Run from the repository root:

~~~bash
python3 tests/smoke_test.py
node tests/service_worker_migration_test.js
node tests/pdf_lib_runtime_test.js
~~~

Both Node tests use built-in modules only. The PDF runtime test evaluates the actual vendored UMD bundle, inserts text and a PNG image, exports the document, reopens it, edits the reopened page, then exports and reopens it a second time. It seeds a v15 cache with 605 fixtures and representative editor pages, scripts, styles, PDF.js files and standard fonts. It injects one-time migration Cache.put, per-entry Cache.delete and CacheStorage.delete failures, plus runtime Cache.match and Cache.put failures. A representative legacy editor script still references the original pinned cdnjs URL; the fixture also seeds the matching cross-origin cache entry and checks offline resolution of that exact URL. An unrelated CDN entry is deliberately excluded. The test verifies fixture body integrity, old-cache cleanup, API hostname mapping, that a successful network response survives Cache Storage read/write failures, offline navigation and versioned-to-unversioned cache fallback.

## Browser test using the previous v15 cache baseline

Use a disposable Cloudflare Pages branch preview and a dedicated browser profile. Never use production. Unknown pages.dev hosts receive an empty API base; server-backed jobs must remain disabled.

This browser test recreates the resource-key list from the previous main-branch v15 worker. Resource bodies are fetched from the disposable branch preview and placed into a synthetic v15 cache; it does not access or modify a production browser cache.

1. Open the branch preview and confirm /assets/config.js sets API to an empty string for its pages.dev hostname.
2. In DevTools Console, unregister any worker on this dedicated test origin and delete only easypdf-v* and pdfkit-share caches.
3. Recreate the previous v15 shell key list (homepage, visited tool page URLs, shared CSS/JS assets, PDF.js bundle/worker/fonts, icons and PWA assets) by fetching those same-origin URLs with cache:"reload" and storing successful responses in easypdf-v15.
4. Add 605 fixture URLs under /__migration-fixture__/ with body fixture-N. Also seed the exact legacy dependency key https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js using a no-cors Request and response fetched while online; the prior v15 worker cached this cross-origin script response. Do not seed unrelated CDN URLs.
5. Register /sw.js and wait for navigator.serviceWorker.ready.
6. Confirm easypdf-v15 is removed, all fixtures exist exactly once in easypdf-v21, and the exact legacy cdnjs pdf-lib key, old editor page, scripts, styles, PDF.js worker and standard-font resources are present. Unrelated external CDN entries should not be migrated.
7. Set DevTools Network to Offline. Reload /edit-pdf/ and /merge-pdf/. Confirm their pages and dependencies load; the old cached editor script should successfully load pdf-lib through the exact migrated cdnjs cache key. Test Edit PDF with a small PDF. Restore online mode afterwards.
8. Confirm the preview did not issue requests to api.easypdf.co.in. Browser-only tools can be checked there; server-backed tools remain intentionally unavailable.
9. Unregister the test worker and delete only the test caches on this disposable preview origin.

Migration processes at most 200 eligible entries per batch and continues under the same worker version until all eligible entries are migrated. Transient storage errors retry with backoff. If the bounded retry allowance is exhausted, old source caches remain; a later page load, controller change or online event asks the worker to retry. The Node harness validates this retry path with injected one-time failures; it is a deterministic regression test, not a substitute for the disposable-origin browser procedure above.

Never run these tests against production or delete caches from a production browser profile.
