# EasyPDF.co.in frontend

This repository contains the EasyPDF.co.in website frontend, PDF tool pages, browser-side utilities and PWA assets.

**For current production operations, read [DEPLOYMENT.md](DEPLOYMENT.md) first.** It documents the live Hostinger VPS, Cloudflare DNS and Full (strict) TLS, Traefik routes, Let's Encrypt certificates, frontend/API separation, staging topology, deployment checks and rollback procedure.

The current public frontend is served from the Hostinger VPS behind Cloudflare and Traefik. The production PDF API remains a separate service at https://api.easypdf.co.in. GitHub Pages and Render files in the repository are retained for legacy/fallback purposes and do not describe the live production origin.

## Development checks

Run from the repository root:

```bash
python3 tests/smoke_test.py
node --check assets/easypdf.js
node --check assets/site-enhancements.js
node --check assets/config.js
node --check pwa.js
node --check sw.js
```

Use a reviewed release branch and pull request. A GitHub push does not, by itself, deploy the Hostinger VPS. Never commit private backend credentials or server secrets to this public frontend repository.
