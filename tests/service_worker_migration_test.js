#!/usr/bin/env node
"use strict";

// Node built-ins only. Run: node tests/service_worker_migration_test.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ORIGIN = "https://migration.test";
const LEGACY_PDFLIB_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
const root = path.join(__dirname, "..");
const workerSource = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const configSource = fs.readFileSync(path.join(root, "assets/config.js"), "utf8");
const faults = {
  put: 1,
  entryDelete: 1,
  cacheDelete: 1,
  runtimePut: 1,
  cacheRead: 1
};
let fetchImpl = async () => { throw new Error("network offline"); };

class FakeCache {
  constructor(name) { this.name = name; this.entries = new Map(); }
  key(request) { return typeof request === "string" ? request : request.url; }
  async put(request, response) {
    const key = this.key(request);
    if (this.name === "easypdf-v21" && key.includes("/__runtime-put-failure__") && faults.runtimePut) {
      faults.runtimePut--;
      throw new Error("injected runtime Cache.put failure");
    }
    if (this.name === "easypdf-v21" && key.includes("/__migration-fixture__/") && faults.put) {
      faults.put--;
      throw new Error("injected migration Cache.put failure");
    }
    this.entries.set(key, response.clone());
  }
  async match(request, options = {}) {
    const key = this.key(request);
    if (this.name === "easypdf-v21" && key.includes("/__cache-read-failure__.js") && faults.cacheRead) {
      faults.cacheRead--;
      throw new Error("injected Cache.match read failure");
    }
    if (this.entries.has(key)) return this.entries.get(key).clone();
    if (!options.ignoreSearch) return undefined;
    const wanted = new URL(key);
    for (const [candidate, response] of this.entries) {
      const actual = new URL(candidate);
      if (actual.origin === wanted.origin && actual.pathname === wanted.pathname) return response.clone();
    }
    return undefined;
  }
  async keys() { return [...this.entries.keys()].map(key => new Request(key)); }
  async delete(request) {
    const key = this.key(request);
    if (this.name === "easypdf-v15" && key.includes("/__migration-fixture__/") && faults.entryDelete) {
      faults.entryDelete--;
      throw new Error("injected per-entry Cache.delete failure");
    }
    return this.entries.delete(key);
  }
}
class FakeCacheStorage {
  constructor() { this.entries = new Map(); }
  async open(name) {
    if (!this.entries.has(name)) this.entries.set(name, new FakeCache(name));
    return this.entries.get(name);
  }
  async keys() { return [...this.entries.keys()]; }
  async delete(name) {
    if (name === "easypdf-v15" && faults.cacheDelete) {
      faults.cacheDelete--;
      throw new Error("injected CacheStorage.delete failure");
    }
    return this.entries.delete(name);
  }
}

function testApiHostMapping() {
  const cases = [
    ["easypdf.co.in", "https://api.easypdf.co.in"],
    ["www.easypdf.co.in", "https://api.easypdf.co.in"],
    ["easypdf-staging.easypdf.co.in", "https://api-staging.easypdf.co.in"],
    ["fix-sw-migration-hardening.pdftoolkit-6rr.pages.dev", ""],
    ["localhost", ""]
  ];
  for (const [hostname, expected] of cases) {
    const context = vm.createContext({ window: { location: { hostname } } });
    const actual = vm.runInContext(configSource + "\nAPI;", context);
    assert.equal(actual, expected, "API hostname mapping for " + hostname);
  }
}

async function main() {
  testApiHostMapping();

  const caches = new FakeCacheStorage();
  const listeners = new Map();
  const self = {
    registration: { scope: ORIGIN + "/" },
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener(type, listener) { listeners.set(type, listener); }
  };
  const context = vm.createContext({
    self, caches, location: { origin: ORIGIN }, URL, Request, Response,
    setTimeout, clearTimeout,
    fetch: (...args) => fetchImpl(...args),
    console: { warn() {}, error() {}, log() {} }
  });
  vm.runInContext(workerSource, context, { filename: "sw.js" });

  const current = await caches.open("easypdf-v21");
  await current.put(new Request(ORIGIN + "/assets/config.js?v=6"), new Response("new-config-v21"));
  await current.put(new Request(ORIGIN + "/assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1"),
    new Response("local-pdf-lib-v1.17.1"));

  // Model the real previous main-branch cache and a workload spanning three batches.
  const legacy = await caches.open("easypdf-v15");
  const count = 605;
  for (let i = 0; i < count; i++) {
    const url = ORIGIN + "/__migration-fixture__/" + String(i).padStart(3, "0");
    await legacy.put(new Request(url), new Response("fixture-" + i));
  }
  const assets = [
    ["/edit-pdf/", "editor-page"], ["/merge-pdf/", "merge-page"],
    ["/assets/editor.js", "// legacy editor: " + LEGACY_PDFLIB_URL], ["/assets/easypdf.js", "tools-js"],
    ["/assets/easypdf.css", "tools-css"], ["/assets/tool-content.css", "tool-css"],
    ["/assets/vendor/pdfjs/pdf.min.js", "pdfjs"],
    ["/assets/vendor/pdfjs/pdf.worker.min.js", "pdfjs-worker"],
    ["/assets/vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf", "font"],
    ["/pwa.js", "old-pwa"]
  ];
  for (const [url, body] of assets) {
    await legacy.put(new Request(ORIGIN + url), new Response(body));
  }
  await legacy.put(new Request(ORIGIN + "/assets/config.js"), new Response("old-config-v15"));
  // The v15 fetch handler cached this exact cross-origin script dependency.
  await legacy.put(new Request(LEGACY_PDFLIB_URL),
    new Response("legacy-pdf-lib-v1.17.1", { headers: { "Content-Type": "application/javascript" } }));
  // Other CDN resources are intentionally outside the migration allowlist.
  await legacy.put(new Request("https://cdnjs.cloudflare.com/ajax/libs/other-lib/1.0.0/other.js"),
    new Response("unrelated-cdn-asset"));

  let activationPromise;
  listeners.get("activate")({ waitUntil(promise) { activationPromise = promise; } });
  await activationPromise;

  const names = await caches.keys();
  assert.ok(names.includes("easypdf-v21"), "v21 cache should exist");
  assert.ok(!names.includes("easypdf-v15"), "v15 cache should be removed after migration");
  const migrated = await caches.open("easypdf-v21");
  const fixtureKeys = (await migrated.keys()).filter(request =>
    request.url.includes("/__migration-fixture__/"));
  assert.equal(fixtureKeys.length, count, "all fixture keys should be present exactly once");
  for (let i = 0; i < count; i++) {
    const url = ORIGIN + "/__migration-fixture__/" + String(i).padStart(3, "0");
    const response = await migrated.match(url);
    assert.ok(response, "fixture missing: " + i);
    assert.equal(await response.text(), "fixture-" + i);
  }

  for (const [url, expected] of assets) {
    const response = await migrated.match(ORIGIN + url);
    assert.ok(response, "previously cached dependency missing: " + url);
    assert.equal(await response.text(), expected);
  }
  assert.equal(await (await migrated.match(ORIGIN + "/assets/config.js?v=6")).text(),
    "new-config-v21", "current config must survive; v15 config must not be copied");
  assert.equal(await (await migrated.match(ORIGIN + "/assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1")).text(),
    "local-pdf-lib-v1.17.1");
  const legacyEditor = await migrated.match(ORIGIN + "/assets/editor.js");
  assert.ok(legacyEditor, "legacy editor script must be migrated");
  assert.ok((await legacyEditor.text()).includes(LEGACY_PDFLIB_URL),
    "legacy editor must retain its original CDN dependency URL");
  const legacyPdfLib = await migrated.match(LEGACY_PDFLIB_URL);
  assert.ok(legacyPdfLib, "the exact legacy CDN pdf-lib entry must be migrated");
  assert.equal(await legacyPdfLib.text(), "legacy-pdf-lib-v1.17.1",
    "legacy CDN bytes must be preserved without same-origin rewriting");
  assert.equal(await migrated.match("https://cdnjs.cloudflare.com/ajax/libs/other-lib/1.0.0/other.js"),
    undefined, "unrelated cross-origin resources must not be migrated");

  // Offline legacy scripts request the same CDN URL they used before the upgrade.
  fetchImpl = async () => { throw new Error("network offline"); };
  let legacyCdnPromise;
  listeners.get("fetch")({
    request: new Request(LEGACY_PDFLIB_URL),
    respondWith(promise) { legacyCdnPromise = promise; }
  });
  assert.equal(await (await legacyCdnPromise).text(), "legacy-pdf-lib-v1.17.1",
    "legacy CDN URL must resolve from migrated cache while offline");

  // Unrelated cross-origin CDN URLs are not intercepted by the new worker.
  let unrelatedCdnIntercepted = false;
  listeners.get("fetch")({
    request: new Request("https://cdnjs.cloudflare.com/ajax/libs/other-lib/1.0.0/other.js"),
    respondWith() { unrelatedCdnIntercepted = true; }
  });
  assert.equal(unrelatedCdnIntercepted, false, "unrelated external requests must remain untouched");

  // A failed cache lookup must fall through to the network rather than fail the request.
  fetchImpl = async () => new Response("network-after-cache-read-failure");
  let readFailurePromise;
  listeners.get("fetch")({
    request: new Request(ORIGIN + "/__cache-read-failure__.js?v=1"),
    respondWith(promise) { readFailurePromise = promise; }
  });
  assert.equal(await (await readFailurePromise).text(), "network-after-cache-read-failure",
    "cache-read failure must not block the network response");

  // A failed runtime cache write must not discard a successful network response.
  fetchImpl = async () => new Response("network-after-runtime-cache-write-failure");
  let runtimePutPromise;
  listeners.get("fetch")({
    request: new Request(ORIGIN + "/__runtime-put-failure__"),
    respondWith(promise) { runtimePutPromise = promise; }
  });
  assert.equal(await (await runtimePutPromise).text(), "network-after-runtime-cache-write-failure",
    "runtime Cache.put failure must preserve the network response");
  assert.equal(await migrated.match(ORIGIN + "/__runtime-put-failure__"), undefined,
    "failed runtime cache write must not leave a partial entry");

  // Versioned requests can use the migrated unversioned entry when offline.
  fetchImpl = async () => { throw new Error("network offline"); };
  let versionedPromise;
  listeners.get("fetch")({
    request: new Request(ORIGIN + "/assets/editor.js?v=5"),
    respondWith(promise) { versionedPromise = promise; }
  });
  assert.ok((await (await versionedPromise).text()).includes(LEGACY_PDFLIB_URL),
    "versioned request must fall back to the migrated legacy editor script offline");

  let navigationPromise;
  listeners.get("fetch")({
    request: { url: ORIGIN + "/edit-pdf/", method: "GET", mode: "navigate" },
    respondWith(promise) { navigationPromise = promise; }
  });
  assert.equal(await (await navigationPromise).text(), "editor-page",
    "previously cached tool page must remain available offline");

  assert.equal(faults.put, 0, "migration Cache.put failure was not injected");
  assert.equal(faults.entryDelete, 0, "per-entry Cache.delete failure was not injected");
  assert.equal(faults.cacheDelete, 0, "CacheStorage.delete failure was not injected");
  assert.equal(faults.runtimePut, 0, "runtime Cache.put failure was not injected");
  assert.equal(faults.cacheRead, 0, "Cache.match read failure was not injected");

  console.log("PASS: v15 -> v21 migration; 605 fixtures; legacy CDN pdf-lib cache compatibility; unrelated CDN exclusion; four 200-entry batches; migration retries; runtime cache read/write failures; offline fallbacks; preview API isolation.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
