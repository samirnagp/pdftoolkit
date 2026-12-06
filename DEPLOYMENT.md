# EasyPDF frontend — safe branch deployment guide

This change set is on `fixes/adsense-readiness-audit`. It is intentionally separate from `main`.

## Production safety

- Do not merge this branch until the preview and browser checks pass.
- Keep the current Render production service connected to `main`.
- Do not change the production service's branch, custom domain, DNS, API URL, or backend.
- Render preview deployment (if enabled for this repository) should build this branch as a separate preview. Verify the preview URL before opening a pull request for merge.

## Changes in this branch

- Replaced the missing `python3 build_pages.py` Render build command with the dependency-free static smoke test. The test fails the build if important files/routes are missing.
- Repaired the smoke test's stale expectations: it now checks the actual `site.js`/logo scripts, real cache-version format, core assets and sitemap routes.
- Moved optional GA4 and AdSense loading behind explicit cookie acceptance. Rejecting consent does not load either integration. IDs remain blank in `assets/config.js` until the site owner supplies valid IDs.
- Updated the service worker shell to cache the actual shared stylesheet and scripts and bumped its cache to `easypdf-v10`.
- Corrected the Disclaimer email link and made its advertising wording conditional.
- Aligned the Privacy Policy analytics/advertising descriptions with optional, consent-gated integrations and removed malformed provider wording.

## Render configuration

The `render.yaml` static service uses:
- Build command: `python3 tests/smoke_test.py`
- Publish directory: `.`

No package installation or generated-page build is required by this configuration. If the Render service uses dashboard-level settings that override `render.yaml`, keep production settings untouched and configure a separate preview service for this branch.

## Google integrations

`assets/config.js` intentionally keeps these values blank:
```js
const GA_MEASUREMENT_ID = "";
const ADSENSE_CLIENT_ID = "";
const ADSENSE_SLOT_IDS = [];
```

Only configure GA4 after creating a real Measurement ID. Only configure AdSense after account approval and after creating real ad units. Add ads only in suitable content areas, never beside upload, conversion, progress, preview or download controls. The current branch does not fabricate slot IDs or claim AdSense approval.

The existing `ads.txt` publisher line and homepage AdSense account meta tag are retained.

## Local verification

From the repository root:

```bash
python3 tests/smoke_test.py
node --check assets/site.js
node --check assets/site-enhancements.js
node --check assets/config.js
node --check sw.js
node --check assets/easypdf.js
```

Then use the branch preview and verify:

1. Homepage, legal pages and all sitemap-listed tool routes load without 404s.
2. Cookie banner appears for a new visitor.
3. Accept loads the optional configuration and enhancements; Reject does not load GA4 or AdSense.
4. Cookie settings can reopen the consent prompt.
5. Existing tool search, category filters, menus, file processing and downloads still work.
6. Service worker updates to `easypdf-v10` and caches the current assets.
7. Check browser console/network for missing assets and blocked API requests.

Automated smoke checks and syntax checks do not prove live backend conversion correctness or AdSense approval. Test all conversions against the branch preview and existing API before merging.

## Rollback

Because production remains on `main`, no production rollback is needed while this branch is under review. If this branch is ever merged and later causes a regression, revert the merge commit and redeploy the prior production commit. The backend and DNS are independent and should not be changed for a frontend rollback.
```
