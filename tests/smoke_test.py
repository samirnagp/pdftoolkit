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
check("easypdf-v15" in sw, "Expected service-worker cache version easypdf-v15.")

check('/assets/homepage.css' in home, "Redesigned homepage stylesheet is missing.")
check('/assets/consent.css' in home, "Consent stylesheet is missing.")
check('/assets/consent.js' in home, "Consent manager is missing.")
check('/pwa.js' in home, "PWA install script is missing.")
check('application/ld+json' in home, "Homepage structured data is missing.")
check("rep: { srv: 'repair', ext: PDF }" in engine, "Repair PDF is not wired to the repair endpoint.")

for asset in (
    './assets/homepage.css',
    './assets/consent.css',
    './assets/consent.js',
    './assets/site.js',
    './assets/logo.js',
    './pwa.js',
):
    check(asset in sw, f"Service worker shell is missing {asset}.")

check((ROOT / "google87958db414d318c8.html").exists(), "Search Console verification file is missing.")
check((ROOT / "robots.txt").exists(), "robots.txt is missing.")
check((ROOT / "manifest.webmanifest").exists(), "PWA manifest is missing.")

for page in ROOT.rglob("*.html"):
    if any(part in {"assets", "icons", "screenshots", "vendor"} for part in page.parts):
        continue
    html = page.read_text(encoding="utf-8", errors="replace")
    refs = re.findall(r"(?:src|href)=['\"](/[^'\"?#]+)", html)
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
