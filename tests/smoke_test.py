#!/usr/bin/env python3
"""Dependency-free static-site checks for the EasyPDF frontend."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
errors = []

def check(condition, message):
    if not condition:
        errors.append(message)

def local_target(url):
    path = url.split("#", 1)[0].split("?", 1)[0]
    if not path or path.startswith(("http://", "https://", "mailto:", "tel:", "data:")):
        return None
    if not path.startswith("/"):
        return None
    target = ROOT / path.lstrip("/")
    if path.endswith("/"):
        target = target / "index.html"
    return target

home = (ROOT / "index.html").read_text(encoding="utf-8")
config = (ROOT / "assets/config.js").read_text(encoding="utf-8")
engine = (ROOT / "assets/easypdf.js").read_text(encoding="utf-8")
site_js = (ROOT / "assets/site.js").read_text(encoding="utf-8")
enhancements = (ROOT / "assets/site-enhancements.js").read_text(encoding="utf-8")
sw = (ROOT / "sw.js").read_text(encoding="utf-8")

check("https://api.easypdf.co.in" in config, "API base URL is not configured.")
check('/assets/site.js' in home, "Homepage does not load its site script.")
check('/assets/logo.js' in home, "Homepage does not load the logo script.")
check("site-enhancements.js" in site_js, "Consent loader does not reference site enhancements.")
check("config.js" in site_js, "Consent loader does not load public integration configuration.")
check("pdfPreview" in engine, "PDF result preview logic is missing.")
check("unavailable" in engine, "Unavailable backend tools are not guarded.")
check("function loadAdsense" in enhancements, "AdSense loader is missing.")
check("function loadAnalytics" in enhancements, "Analytics loader is missing.")
check(bool(re.search(r'const CACHE\s*=\s*["\']easypdf-v[0-9]+["\']', sw)), "Service worker cache version is missing.")
for required in ("google87958db414d318c8.html", "robots.txt", "manifest.webmanifest", "ads.txt"):
    check((ROOT / required).is_file(), f"Required root file is missing: {required}")

# Validate absolute same-origin file references across every HTML page.
for page in ROOT.rglob("*.html"):
    if any(part in {"assets", "icons", "screenshots", "vendor"} for part in page.parts):
        continue
    html = page.read_text(encoding="utf-8", errors="replace")
    refs = re.findall(r'(?:src|href)=["\'](/[^"\'?#]+)', html)
    for ref in refs:
        target = local_target(ref)
        if target is not None and not target.exists():
            errors.append(f"{page.relative_to(ROOT)} references missing {ref}")

# Check sitemap XML and every listed route.
try:
    tree = ET.parse(ROOT / "sitemap.xml")
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    for loc in tree.findall(".//s:loc", ns):
        url = (loc.text or "").replace("https://easypdf.co.in", "")
        target = local_target(url or "/")
        if target is None or not target.exists():
            errors.append(f"Sitemap target missing: {url}")
except Exception as exc:
    errors.append(f"sitemap.xml is invalid: {exc}")

if errors:
    print("FAIL")
    for error in errors:
        print(" -", error)
    raise SystemExit(1)
print("PASS: EasyPDF static frontend smoke checks.")
