#!/usr/bin/env python3
"""Dependency-free smoke checks for the redesigned EasyPDF static frontend."""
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

check('https://api.easypdf.co.in' in config, 'API base URL is not configured.')
check('/assets/site.js' in home, 'Redesigned home page does not load site.js.')
check('/assets/logo.js' in home, 'Redesigned home page does not load logo.js.')
check('/assets/homepage.css' in home, 'Redesigned homepage stylesheet is missing.')
check('pdfPreview' in engine, 'PDF result preview logic is missing.')
check("rep: { srv: 'repair', ext: PDF }" in engine, 'Repair PDF is not wired to POST /api/repair.')
check('unavailable:' not in engine, 'A tool is still marked unavailable.')
check('easypdf-v9' in sw, 'Expected service-worker cache version easypdf-v9.')
for asset in ('./assets/site.js', './assets/logo.js', './assets/style.css', './assets/homepage.css'):
    check(asset in sw, f'Service worker shell is missing {asset}.')
check((ROOT / "google87958db414d318c8.html").exists(), 'Search Console verification file is missing.')
check((ROOT / "robots.txt").exists(), 'robots.txt is missing.')
check((ROOT / "manifest.webmanifest").exists(), 'PWA manifest is missing.')

for page in ROOT.rglob("*.html"):
    if any(part in {"assets", "icons", "screenshots", "vendor"} for part in page.parts):
        continue
    html = page.read_text(encoding="utf-8", errors="replace")
    refs = re.findall(r"""(?:src|href)=([\'"])(/[^\'"]+)""", html)
    for _quote, ref in refs:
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
print("PASS: EasyPDF redesigned frontend smoke checks.")
