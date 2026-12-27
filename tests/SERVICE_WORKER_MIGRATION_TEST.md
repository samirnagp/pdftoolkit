# Service-worker migration boundary and integrity test

Purpose: verify the 200 eligible-entry processing limit (copies and duplicate removals), retry, cache cleanup and fixture integrity.

WARNING: use only a disposable preview and dedicated browser origin. Never use production.

## 1. Prepare the test origin
Open /offline.html in the isolated preview and use the browser console.

## 2. Reset and seed the test origin
Use a dedicated browser profile. Unregister existing workers and delete only these test caches:
```js
(async()=>{const rs=await navigator.serviceWorker.getRegistrations();const u=await Promise.all(rs.map(r=>r.unregister()));const names=await caches.keys();const d=[];for(const n of ["easypdf-v19","easypdf-v20","easypdf-v21"])if(names.includes(n)&&await caches.delete(n))d.push(n);console.log({unregistered:u,deleted:d,registrations:await navigator.serviceWorker.getRegistrations(),caches:await caches.keys()});})();
```
Confirm no registrations or caches remain. Then seed v19 before registering v20:
```js
(async()=>{if((await navigator.serviceWorker.getRegistrations()).length)throw Error("Worker still registered");const c=await caches.open("easypdf-v19");for(let i=0;i<201;i++){const u=new URL("__migration-fixture__/"+String(i).padStart(3,"0"),location.origin);await c.put(new Request(u),new Response("fixture-"+i));}console.log("Seeded:",(await c.keys()).length);})();
```
Expected: 201 seeded entries.

## 3. Activate v20 and check the migration limit
Register /sw.js in the browser console and wait for activation:
```js
(async()=>{const r=await navigator.serviceWorker.register("/sw.js");await navigator.serviceWorker.ready;console.log(r.active?.scriptURL,r.active?.state);})();
```
Expected: 200 fixtures in v20, 1 in v19, and the v19 cache remains.
```js
(async()=>{const ns=await caches.keys(),p=location.origin+"/__migration-fixture__/";const count=async n=>{if(!ns.includes(n))return 0;return(await(await caches.open(n)).keys()).filter(r=>r.url.startsWith(p)).length;};console.table({v20:await count("easypdf-v20"),v19:await count("easypdf-v19"),v19Exists:ns.includes("easypdf-v19")});})();
```

## 4. Activate v21 and verify retry
On the VPS, set TEST_CONTAINER to the disposable preview container name:
```bash
: "${TEST_CONTAINER:?Set disposable preview container name}"
docker exec "$TEST_CONTAINER" sh -lc 'set -eu; cp /usr/share/nginx/html/sw.js /tmp/sw-v20-test-backup.js; sed -i "s/const CACHE = \"easypdf-v20\";/const CACHE = \"easypdf-v21\"/" /usr/share/nginx/html/sw.js; grep -n "const CACHE" /usr/share/nginx/html/sw.js'
```
In the browser console, update the registered worker and wait for v21 activation:
```js
(async()=>{const r=await navigator.serviceWorker.getRegistration();if(!r)throw Error("No worker");const previous=r.active;await r.update();for(let i=0;i<60;i++){if(r.active&&r.active!==previous&&r.active.state==="activated")break;await new Promise(x=>setTimeout(x,250));}if(!r.active||r.active===previous||r.active.state!=="activated")throw Error("New worker did not activate");console.log("New worker:",r.active.scriptURL,r.active.state,await caches.keys());})();
```
Expected: v19 is removed. The fixture distribution across v20 and v21 is not necessarily 200/1 because the 200-operation budget also counts other eligible entries and duplicate removals. The pass condition is that all 201 fixtures remain exactly once, with their original bodies. Section 5 verifies this.

Count each cache separately:

```js
(async()=>{const ns=await caches.keys(),p=location.origin+"/__migration-fixture__/",count=async n=>{if(!ns.includes(n))return 0;return(await(await caches.open(n)).keys()).filter(r=>r.url.startsWith(p)).length;};console.table({v21:await count("easypdf-v21"),v20:await count("easypdf-v20"),v19Exists:ns.includes("easypdf-v19")});})();
```

## 5. Verify every fixture and response body
Expected: 201 entries found exactly once, with their original response bodies.
```js
(async()=>{const ns=await caches.keys(),cs=["easypdf-v21","easypdf-v20"].filter(n=>ns.includes(n)),p=location.origin+"/__migration-fixture__/",missing=[],duplicates=[],wrong=[];let found=0;for(let i=0;i<201;i++){const u=p+String(i).padStart(3,"0"),hits=[];for(const n of cs){const r=await(await caches.open(n)).match(u);if(r)hits.push(await r.text());}if(!hits.length)missing.push(i);if(hits.length>1)duplicates.push(i);if(hits.length===1){found++;if(hits[0]!=="fixture-"+i)wrong.push(i);}}console.table({expected:201,found,missing:missing.length,duplicates:duplicates.length,incorrectBodies:wrong.length,v19Removed:!ns.includes("easypdf-v19")});})();
```
Pass: found=201; missing=0; duplicates=0; incorrectBodies=0; v19Removed=true.

## 6. Clean up the test environment
In the same browser origin, unregister the test worker and delete only the three test caches:
```js
(async()=>{const rs=await navigator.serviceWorker.getRegistrations();const u=await Promise.all(rs.map(r=>r.unregister()));const ns=await caches.keys(),d=[];for(const n of ["easypdf-v19","easypdf-v20","easypdf-v21"])if(ns.includes(n)&&await caches.delete(n))d.push(n);console.log({unregistered:u,deleted:d,remainingRegistrations:await navigator.serviceWorker.getRegistrations(),remainingCaches:await caches.keys()});})();
```
On the VPS, restore the worker inside the disposable preview container:
```bash
: "${TEST_CONTAINER:?Set the disposable preview container name}"
docker exec "$TEST_CONTAINER" sh -lc 'set -eu; cp /tmp/sw-v20-test-backup.js /usr/share/nginx/html/sw.js; grep -n "const CACHE" /usr/share/nginx/html/sw.js'
```
Expected: easypdf-v20. Record both migration-stage counts, the fixture integrity result, and browser console errors.
Never run against production. No Git worktree or image changes are required by this test.
