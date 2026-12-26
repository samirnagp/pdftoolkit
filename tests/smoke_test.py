#!/usr/bin/env python3
"""Dependency-free smoke checks for the EasyPDF static frontend."""
from pathlib import Path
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
sw = (ROOT / "sw.js").read_text(encoding="utf-8")

check("https://api.easypdf.co.in" in config, "API base URL is not configured.")
check("site-enhancements.js" in home, "Home page does not load enhancements.")

consent = (ROOT / "assets/consent.js").read_text(encoding="utf-8")
enhancements = (ROOT / "assets/site-enhancements.js").read_text(encoding="utf-8")
check("window.EasyPDFConsent" in consent, "Consent manager API is missing.")
check("easypdf:consentchange" in consent, "Consent manager event is missing.")
check("easypdf:consentchange" in enhancements, "Consent integration listener is missing.")
check("analytics_storage: 'denied'" in enhancements, "Analytics is not denied by default.")
check("ad_storage: 'denied'" in enhancements, "Advertising is not denied by default.")
check('ca-pub-0745097703880050' in config, "AdSense publisher ID is not configured.")
check("pdfPreview" in engine, "PDF result preview logic is missing.")
check("cur.unavailable" in engine, "Unavailable backend tools are not guarded.")

check('/assets/homepage.css' in home, "Redesigned homepage stylesheet is missing.")
check('/assets/consent.css' in home, "Consent stylesheet is missing.")
check('/assets/consent.js' in home, "Consent manager is missing.")
check('/pwa.js' in home, "PWA install script is missing.")
check('application/ld+json' in home, "Homepage structured data is missing.")
check("rep: { srv: 'repair', ext: PDF }" in engine, "Repair PDF is not wired to the repair endpoint.")

# Phase 1 regression checks: install only the lightweight homepage shell.
shell_match = re.search(r"const SHELL = \[(.*?)\];", sw, re.DOTALL)
check(shell_match is not None, "Service-worker shell list is missing.")
shell = shell_match.group(1) if shell_match else ""
check('const CACHE = "easypdf-v19"' in sw, "Service-worker cache version was not bumped to v19.")

for required in (
    "./",
    "./index.html",
    "./offline.html",
    "./manifest.webmanifest",
    "./assets/homepage.css?v=3",
    "./assets/site.js",
    "./assets/config.js?v=6",
    "./assets/consent.js?v=2",
    "./assets/site-enhancements.js?v=6",
    "./assets/logo.png",
    "./pwa.js",
):
    check(required in shell, f"Core offline shell is missing {required}.")

for forbidden in (
    "vendor/pdfjs",
    "pdf.min.js",
    "pdf.worker.min.js",
    "standard_fonts",
    "./edit-pdf/",
    "./compress-pdf/",
    "./merge-pdf/",
    "./pdf-to-word/",
):
    check(forbidden not in shell, f"Heavy or tool-specific asset is still pre-cached: {forbidden}")

check("function staleWhileRevalidate(request, event)" in sw, "Static asset stale-while-revalidate is missing.")
check("async function cacheFirst(request)" in sw, "Versioned/heavy asset cache-first path is missing.")
check("url.searchParams.has(\"v\") || isHeavyPdfEngineAsset(request)" in sw, "Versioned and PDF.js cache rules are missing.")
check("function navigationResponse(request)" in sw, "Offline navigation fallback is missing.")
check('request.mode === "navigate"' in sw, "Navigation strategy is missing.")
check('request.method !== "GET"' in sw, "Non-GET requests are not explicitly bypassed.")
check('url.pathname.endsWith("/share-target")' in sw, "PWA Share Target handling is missing.")
check("caches.open(SHARE)" in sw, "PWA Share Target cache is missing.")
check("function migrateOldCaches()" in sw, "Old offline cache migration is missing.")
check("function isMigrationExcluded(request)" in sw, "Migration exclusion policy is missing.")
check("if (isMigrationExcluded(request)) continue;" in sw, "Migration does not apply its exclusion policy.")
check("isHeavyPdfEngineAsset(request)" in sw, "Old PDF.js bundles are not excluded during migration.")
check("isFreshConfigOrServiceWorker(url)" in sw, "Old configuration and service-worker scripts are not excluded.")
check(r"/\.(?:css|js|mjs)$/i.test(url.pathname)" in sw, "Old JavaScript and CSS files are not excluded.")
check("url.origin !== location.origin" in sw, "Cross-origin resources are not excluded from migration.")
check("const MAX_MIGRATED_ENTRIES = 200" in sw, "Old-cache migration is not bounded.")
check("requests.sort((a, b) =>" in sw, "Visited HTML pages are not prioritised during migration.")
check("let hasUnmigratedEligibleEntries = false" in sw, "Migration tracks entries left behind")
check("if (hasUnmigratedEligibleEntries) {" in sw, "Incomplete migration is detected before old-cache deletion")
migration_cleanup = " ".join(sw.split())
check("if (hasUnmigratedEligibleEntries) { break; } await caches.delete(key);" in migration_cleanup,
      "Old cache is deleted only after all eligible entries are migrated")
check("if (migrated >= MAX_MIGRATED_ENTRIES)" in sw, "Migration enforces its entry limit")
check("return { migrated };" in sw, "Migration reports the number of copied entries")
check('a.destination === "document"' in sw, "Migration prioritizes document requests")
check('aUrl.pathname.endsWith("/")' in sw, "Migration prioritizes directory-style routes")
pdf_lib_path = ROOT / "assets/vendor/pdf-lib/pdf-lib.min.js"
pdf_lib_license = ROOT / "assets/vendor/pdf-lib/LICENSE.md"
editor_source = (ROOT / "assets/editor.js").read_text()
tools_source = (ROOT / "assets/easypdf.js").read_text()

check(pdf_lib_path.is_file() and pdf_lib_path.stat().st_size > 400_000,
      "Locally bundled PDF-lib file is missing or unexpectedly small.")
check(pdf_lib_license.is_file(), "PDF-lib licence file is missing.")
check("const PDFLIB_URL = '/assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1';" in editor_source,
      "Editor does not load local PDF-lib.")
check("const PDFLIB_URL = '/assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1';" in tools_source,
      "Browser PDF tools do not load local PDF-lib.")
check("cdnjs.cloudflare.com/ajax/libs/pdf-lib" not in editor_source + tools_source + sw,
      "Old external PDF-lib CDN reference remains.")
check("function isPdfLibCdnAsset(url)" not in sw,
      "Obsolete cross-origin PDF-lib handler remains.")
check("if (url.origin !== location.origin) return;" in sw,
      "Service worker does not enforce same-origin interception.")
check('url.searchParams.has("v") || isHeavyPdfEngineAsset(request)' in sw,
      "Versioned local PDF-lib does not use cache-first strategy.")
check('if (!t.srv) loadPdfLib().catch' in tools_source,
      "Browser-based PDF tools no longer preload PDF-lib.")
check('self.addEventListener("periodicsync"' in sw, "Periodic shell refresh hook is missing.")

check((ROOT / "google87958db414d318c8.html").exists(), "Search Console verification file is missing.")
check((ROOT / "robots.txt").exists(), "robots.txt is missing.")
check((ROOT / "manifest.webmanifest").exists(), "PWA manifest is missing.")

for page in ROOT.rglob("*.html"):
    if any(part in {"assets", "icons", "screenshots", "vendor"} for part in page.parts):
        continue
    html = page.read_text(encoding="utf-8", errors="replace")
    refs = re.findall(r"""(?:src|href)=['"](/[^'"?#]+)""", html)
    for ref in refs:
        if ref.startswith(("/#", "/privacy", "/contact", "/mailto:")):
            continue
        target = ROOT / ref.lstrip("/")
        if not target.exists() and not ref.endswith("/"):
            errors.append(f"{page.relative_to(ROOT)} references missing {ref}")

try:
    tree = ET.parse(ROOT / "sitemap.xml")
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    for loc in tree.findall(".//s:loc", ns):
        path = (loc.text or "").replace("https://easypdf.co.in", "")
        if path == "/":
            target = ROOT / "index.html"
        elif path.endswith("/"):
            target = ROOT / path.strip("/") / "index.html"
        else:
            target = ROOT / path.lstrip("/")
        check(target.exists(), f"Sitemap target missing: {path}")
except Exception as exc:
    errors.append(f"sitemap.xml is invalid: {exc}")

if errors:
    print("FAIL")
    for error in errors:
        print(" -", error)
    raise SystemExit(1)

print("PASS: EasyPDF static frontend smoke checks.")
