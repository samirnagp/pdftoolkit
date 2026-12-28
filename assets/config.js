// EasyPDF public frontend configuration.
// This file is public. Never put private API secrets or admin credentials here.
// Production and staging hosts are explicitly mapped. Unknown hosts (including
// Cloudflare Pages previews and local development) have no API target, preventing
// preview file-processing requests from reaching the production backend.
const HOST = window.location.hostname.toLowerCase();
const IS_PRODUCTION_HOST = HOST === "easypdf.co.in" || HOST === "www.easypdf.co.in";
const IS_STAGING_HOST = HOST === "easypdf-staging.easypdf.co.in";
const API = IS_PRODUCTION_HOST
  ? "https://api.easypdf.co.in"
  : IS_STAGING_HOST
    ? "https://api-staging.easypdf.co.in"
    : "";
const API_KEY = ""; // Leave blank unless the backend explicitly requires a public client key.
const MAX_MB = 25; // Must match the backend upload limit.

// Optional integrations. GA4 stays disabled until a valid measurement ID is supplied.
// AdSense publisher ID is public; ad units also require individual slot IDs.
const GA_MEASUREMENT_ID = "";
const ADSENSE_CLIENT_ID = "ca-pub-0745097703880050";
const ADSENSE_SLOT_IDS = [];
