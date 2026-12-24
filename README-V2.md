# EasyPDF frontend

This repository contains the EasyPDF.co.in static frontend, PDF tool pages, browser-side utilities and PWA assets.

## Start here

- [DEPLOYMENT.md](DEPLOYMENT.md) — current Hostinger VPS production architecture, Cloudflare DNS/TLS, Traefik routing, deployment, verification and rollback.
- [UPGRADE-REPORT.md](UPGRADE-REPORT.md) — frontend changes and verification summary.
- [UPGRADE-NOTES.md](UPGRADE-NOTES.md) — frontend/API integration notes and known limitations.

## Current production hosting

The public frontend is served from a Hostinger VPS through Cloudflare and Traefik to an Nginx Docker container. The production API is a separate service at https://api.easypdf.co.in. GitHub Pages and Render configuration files are retained as legacy/fallback material; they are not the current production frontend origin.

Use a reviewed release branch and pull request for source changes. Do not assume a GitHub push automatically deploys the VPS. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for the controlled release and rollback procedure.

## Local checks

Run from the repository root:

```bash
python3 tests/smoke_test.py
node --check assets/easypdf.js
node --check assets/site-enhancements.js
node --check assets/config.js
node --check pwa.js
node --check sw.js
```

Do not put private backend credentials in frontend JavaScript. The backend must enforce CORS, file validation, upload limits, rate limits and temporary-file cleanup.
