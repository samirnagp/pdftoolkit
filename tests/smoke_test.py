#!/usr/bin/env python3
"""Dependency-free static frontend regression checks."""
from pathlib import Path
import hashlib
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
errors = []

def check(condition, message):
    if not condition:
        errors.append(message)

home = (ROOT / "index.html").read_text(encoding="utf-8")
config = (ROOT / "assets/config.js").read_text(encoding="utf-8")
engine = (ROOT / "assets/easypdf.js").read_text(encoding="utf-8")
editor = (ROOT / "assets/editor.js").read_text(encoding="utf-8")
sw = (ROOT / "sw.js").read_text(encoding="utf-8")
pwa = (ROOT / "pwa.js").read_text(encoding="utf-8")
consent = (ROOT / "assets/consent.js").read_text(encoding="utf-8")
enhancements = (ROOT / "assets/site-enhancements.js").read_text(encoding="utf-8")

check('HOST === "easypdf.co.in"' in config and 'HOST === "www.easypdf.co.in"' in config,
      "Production API must be restricted to production hostnames.")
check('HOST === "easypdf-staging.easypdf.co.in"' in config and
      '"https://api-staging.easypdf.co.in"' in config,
      "Staging hostname must use staging API.")
check('    : "";' in config, "Unknown preview/local hosts must have an empty API base.")

check("site-enhancements.js" in home, "Home page does not load enhancements.")
check("window.EasyPDFConsent" in consent, "Consent manager API is missing.")
check("easypdf:consentchange" in consent and "easypdf:consentchange" in enhancements,
      "Consent integration event is missing.")
check("analytics_storage: 'denied'" in enhancements, "Analytics is not denied by default.")
check("ad_storage: 'denied'" in enhancements, "Advertising is not denied by default.")
check('ca-pub-0745097703880050' in config, "AdSense publisher ID is missing.")
check("pdfPreview" in engine, "PDF result preview logic is missing.")
check("cur.unavailable" in engine, "Unavailable backend tools are not guarded.")
check('/assets/homepage.css' in home, "Homepage stylesheet is missing.")
check('/assets/consent.css' in home and '/assets/consent.js' in home,
      "Consent assets are missing from homepage.")
check('/pwa.js' in home, "PWA helper is missing from homepage.")
check('application/ld+json' in home, "Homepage structured data is missing.")
check("rep: { srv: 'repair', ext: PDF }" in engine,
      "Repair PDF is not wired to its backend endpoint.")

shell_match = re.search(r"const SHELL = \[(.*?)\];", sw, re.DOTALL)
check(shell_match is not None, "Service-worker shell list is missing.")
shell = shell_match.group(1) if shell_match else ""
check('const CACHE = "easypdf-v21"' in sw, "Expected service-worker cache version v21.")
for asset in (
    "./", "./index.html", "./offline.html", "./manifest.webmanifest",
    "./assets/homepage.css?v=3", "./assets/site.js", "./assets/config.js?v=6",
    "./assets/consent.js?v=2", "./assets/site-enhancements.js?v=6",
    "./assets/logo.png", "./pwa.js"
):
    check(asset in shell, f"Core offline shell is missing {asset}.")
for asset in ("vendor/pdfjs", "pdf.min.js", "pdf.worker.min.js", "standard_fonts",
              "./edit-pdf/", "./compress-pdf/", "./merge-pdf/", "./pdf-to-word/"):
    check(asset not in shell, f"Heavy/tool-specific asset should remain lazy: {asset}")

check("function staleWhileRevalidate(request, event)" in sw, "SWR strategy is missing.")
check("async function cacheFirst(request)" in sw, "Cache-first strategy is missing.")
check("cache.match(request, { ignoreSearch: true })" in sw,
      "Versioned requests cannot fall back to migrated unversioned assets.")
cache_first = re.search(r"async function cacheFirst\(request\) \{([\s\S]*?)\n\}", sw)
check(cache_first is not None and "catch (networkError)" in cache_first.group(1),
      "Versioned fallback must occur only after a network failure.")
check("function navigationResponse(request)" in sw, "Offline navigation fallback is missing.")
check("shell caching unavailable; continuing installation." in sw,
      "Install must tolerate Cache Storage open failure.")
check("Cache Storage may also be unavailable; do not reject the fetch event." in sw,
      "Navigation fallback must tolerate Cache Storage failure.")
check('request.mode === "navigate"' in sw, "Navigation strategy is missing.")
check('request.method !== "GET"' in sw, "Non-GET requests are not explicitly bypassed.")
check('url.pathname.endsWith("/share-target")' in sw, "PWA Share Target handling is missing.")

check("function isWithinScope(url)" in sw, "Migration scope helper is missing.")
check("url.pathname.startsWith(scopePath)" in sw and "url.pathname === scope.pathname" in sw,
      "Migration scope matching is not path-boundary safe.")
check("function migrationTargetFor(request)" in sw, "Migration target helper is missing.")
check("function isLegacyPdfLibRequest(request)" in sw, "Legacy CDN allowlist helper is missing.")
check("return isLegacyPdfLibRequest(request) ? request : null" in sw,
      "Only the exact legacy pdf-lib CDN request may migrate cross-origin.")
check("if (isLegacyPdfLibRequest(request))" in sw and "event.respondWith(cacheFirst(request)" in sw,
      "Legacy CDN script requests must be served from migrated cache entries.")
check("url.origin === location.origin" in sw, "Other cross-origin requests must remain outside the worker.")

check("const MAX_PROCESSED_ENTRIES = 200" in sw, "Migration batch size is not bounded.")
check("async function migrateOldCachesBatch()" in sw, "Migration batch function is missing.")
check('result.reason === "limit"' in sw and "setTimeout(resolve, 0)" in sw,
      "Migration does not continue after a bounded batch.")
check("const MAX_STORAGE_RETRIES = 3" in sw, "Migration storage retry limit is missing.")
check("let cacheMigrationPromise = null" in sw, "Migration runs are not serialized.")
check('event.data.type !== "EASYPDF_RETRY_CACHE_MIGRATION"' in sw and
      'postMessage({ type: "EASYPDF_RETRY_CACHE_MIGRATION" })' in pwa,
      "Page lifecycle events cannot retry interrupted migration.")
check("await current.put(destinationRequest, response.clone());" in sw,
      "Migration must clone responses before writing.")
check("await previous.delete(request);" in sw,
      "Migration must clean old entries only after destination handling.")
check("The destination is safe; preserve the source if cleanup fails." in sw,
      "Migration must preserve source when deletion fails.")

pdf_lib = ROOT / "assets/vendor/pdf-lib/pdf-lib.min.js"
licence = ROOT / "assets/vendor/pdf-lib/LICENSE.md"
notices_file = ROOT / "assets/vendor/pdf-lib/THIRD_PARTY_NOTICES.md"
check(pdf_lib.is_file() and pdf_lib.stat().st_size > 400_000, "Local pdf-lib bundle is missing.")
check(licence.is_file(), "pdf-lib MIT licence is missing.")
check(notices_file.is_file(), "pdf-lib provenance record is missing.")
if pdf_lib.is_file():
    digest = hashlib.sha256(pdf_lib.read_bytes()).hexdigest()
    check(digest == "278627f3a5e3efa95e77ab565f10831d3cdb9cbb617ef8388d6ff4bf962d4887", "pdf-lib SHA-256 does not match the normalized upstream file.")
    suffix = bytes([10]) + b"//# sourceMappingURL=pdf-lib.min.js.map" + bytes([10])
    upstream_bytes = pdf_lib.read_bytes() + suffix
    git_blob = hashlib.sha1(b"blob " + str(len(upstream_bytes)).encode() + bytes([0]) + upstream_bytes).hexdigest()
    check(git_blob == "edb12c72cdaa11b608eb5967cf1531892b7f3b31",
          "Reconstructed upstream cdnjs Git blob does not match its independent object ID.")
    check("sourceMappingURL=pdf-lib.min.js.map" not in
          pdf_lib.read_text(encoding="utf-8", errors="replace"),
          "pdf-lib references an unavailable source map.")
if notices_file.is_file():
    notice = notices_file.read_text(encoding="utf-8")
    check("pdf-lib/tree/v1.17.1" in notice and "278627f3a5e3efa95e77ab565f10831d3cdb9cbb617ef8388d6ff4bf962d4887" in notice and "edb12c72cdaa11b608eb5967cf1531892b7f3b31" in notice,
          "pdf-lib provenance must include the exact tag and checksum.")

pdf_url = "const PDFLIB_URL = '/assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1';"
check(pdf_url in editor and pdf_url in engine, "Editor/tools must use local pdf-lib.")
check("cdnjs.cloudflare.com/ajax/libs/pdf-lib" not in editor + engine,
      "Current editor/tools must not depend on the external pdf-lib CDN.")
check("https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js" in sw,
      "The exact legacy CDN dependency must remain allowlisted for cache migration.")
check("./assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1" not in shell,
      "The 525 KB pdf-lib bundle must not be downloaded during initial install.")
check("const PDFLIB_URL = '/assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1';" in editor + engine,
      "Current PDF workflows must lazy-load the local pinned pdf-lib bundle.")

for required in ("google87958db414d318c8.html", "robots.txt", "manifest.webmanifest"):
    check((ROOT / required).exists(), f"Required site file is missing: {required}")
for page in ROOT.rglob("*.html"):
    if any(part in {"assets", "icons", "screenshots", "vendor"} for part in page.parts):
        continue
    html = page.read_text(encoding="utf-8", errors="replace")
    for url in re.findall(r"""(?:src|href)=['"](/[^'"?#]+)['"]""", html):
        if url.startswith(("/#", "/privacy", "/contact", "/mailto:")):
            continue
        target = ROOT / url.lstrip("/")
        if not target.exists() and not url.endswith("/"):
            errors.append(f"{page.relative_to(ROOT)} references missing {url}")

try:
    sitemap = ET.parse(ROOT / "sitemap.xml")
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    for loc in sitemap.findall(".//s:loc", ns):
        url = (loc.text or "").replace("https://easypdf.co.in", "")
        target = (ROOT / "index.html") if url == "/" else (
            ROOT / url.strip("/") / "index.html" if url.endswith("/") else ROOT / url.lstrip("/")
        )
        check(target.exists(), f"Sitemap target missing: {url}")
except Exception as exc:
    errors.append(f"sitemap.xml is invalid: {exc}")

if errors:
    print("FAIL")
    for error in errors:
        print(" -", error)
    raise SystemExit(1)
print("PASS: EasyPDF static frontend regression checks.")
