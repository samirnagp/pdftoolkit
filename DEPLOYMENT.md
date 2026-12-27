# EasyPDF production deployment and operations

This document describes the **live EasyPDF.co.in production topology on the Hostinger VPS** and the controlled procedure for future frontend releases. It supersedes the older GitHub Pages / Render deployment instructions.

**Last verified:** 24 December 2026
**Repository release branch:** integration/vps-production-20261224
**Application release commit at the time of this deployment:** 5eca20d590da9287fe07ecfe0853f3a918a64a16

## 1. Live architecture

Production requests follow this path:

~~~
Visitor
  |
  v
Cloudflare (DNS proxy, HTTPS edge, HSTS)
  |
  | HTTPS :443
  v
Traefik on the Hostinger VPS
  |
  | HTTP to loopback :18096
  v
Nginx frontend container
  |
  +-- Static homepage, tool pages, assets and PWA
  |
  +-- Browser requests to https://api.easypdf.co.in
          |
          v
       Traefik API router
          |
          | HTTP to loopback :8000
          v
       Existing production PDF API container
~~~

The frontend and backend are separate services. A frontend release must not rebuild, stop, or replace the production API container.

### Host and domain responsibilities

| Component | Responsibility |
|---|---|
| GoDaddy | Domain registrar for easypdf.co.in |
| Cloudflare | Authoritative DNS, proxied website records, edge HTTPS and HSTS |
| Hostinger VPS | Runs Traefik, frontend Nginx container and PDF API containers |
| GitHub | Source repository and release history |

The domain uses Cloudflare DNS. Do not change nameservers at GoDaddy as part of a frontend deployment.

## 2. Current production configuration

### VPS and ingress

- VPS public IPv4: [VPS address recorded privately]
- Public ingress ports: TCP 80 and 443; SSH uses TCP 22.
- Traefik runs in Docker with host networking.
- Traefik Compose file: host-local path omitted; inspect the active VPS configuration.
- Traefik dynamic file directory: inspect the active file-provider mount on the VPS.
- The directory is mounted read-only into Traefik as /etc/traefik/dynamic.
- The file provider watches the directory, so dynamic route changes are loaded without a Traefik container restart.

Traefik entrypoints are web on port 80 and websecure on port 443. The web entrypoint redirects HTTP to HTTPS. The letsencrypt certificate resolver uses the HTTP-01 challenge on the web entrypoint and stores ACME state in the persistent /letsencrypt volume. Do not delete or replace the ACME storage file.

### Cloudflare DNS

The website records currently point to the VPS:

| Name | Type | Target | Proxy |
|---|---|---|---|
| @ | A | [VPS address recorded privately] | Proxied |
| www | CNAME | easypdf.co.in | Proxied |
| api | A | [VPS address recorded privately] | DNS only |
| api-staging | A | [VPS address recorded privately] | DNS only |
| easypdf-staging | A | [VPS address recorded privately] | DNS only |

Other DNS records, including email authentication records, must be preserved. Do not replace the Cloudflare zone or edit unrelated TXT/MX records during frontend work.

### Cloudflare TLS and HSTS

- Cloudflare SSL/TLS encryption mode: **Full (strict)**.
- Apex and www records are proxied through Cloudflare.
- Traefik has a valid Let's Encrypt certificate covering easypdf.co.in and www.easypdf.co.in.
- Traefik obtains/renews certificates through HTTP-01 on port 80.
- The public website HSTS header is supplied by Cloudflare: max-age=63072000; includeSubDomains.
- The production frontend Traefik router intentionally has **no HSTS middleware**. Do not add origin HSTS there unless the Cloudflare policy is deliberately changed and the public response is rechecked. The previous duplicate public HSTS header was removed by deleting that middleware.
- Nginx still supplies the other origin security headers from security-headers.conf.

Do not switch Cloudflare to Flexible. Keep Full (strict) while the valid origin certificates are in place.

### Traefik dynamic routes

The production frontend route file path is intentionally omitted. Inspect the active file-provider configuration before editing.

Illustrative route structure only; this is not the live configuration:

~~~yaml
http:
  routers:
    easypdf-frontend-production:
      rule: "Host(\`easypdf.co.in\`) || Host(\`www.easypdf.co.in\`)"
      entryPoints:
        - websecure
      service: easypdf-frontend-production
      tls:
        certResolver: letsencrypt

  services:
    easypdf-frontend-production:
      loadBalancer:
        servers:
          - url: "http://127.0.0.1:18000" # illustrative port only
~~~

The production API route file is host-local; inspect the active Traefik configuration.

- Host: api.easypdf.co.in
- Traefik service: easypdf-backend
- Upstream: existing host-local API address; inspect the active route.
- TLS resolver: letsencrypt

Staging routes are separate:

| Hostname | Upstream |
|---|---|
| easypdf-staging.easypdf.co.in | host-local upstream omitted; inspect staging route |
| api-staging.easypdf.co.in | host-local upstream omitted; inspect staging route |

Do not reuse staging routes or ports for production.

### Frontend container currently serving production

The running frontend container retains its rollout-era candidate name:

- Container: inspect the live container name using docker ps.
- Image and tag: inspect the live image using docker ps.
- Host binding: loopback-only; inspect the live Docker port mapping.
- Restart policy: unless-stopped
- Health check: Nginx root request, expected healthy

The word candidate in the container/image name is historical. This is the container currently referenced by the public production Traefik router.

The container is loopback-bound; it is not intended to receive direct public traffic. Traefik is the public ingress.

### Production API

- Public base URL: https://api.easypdf.co.in
- Frontend configuration: assets/config.js
- Frontend upload limit: 25 MB; it must remain consistent with the backend limit.
- API health check: GET https://api.easypdf.co.in/health
- Production CORS allows https://easypdf.co.in and https://www.easypdf.co.in.
- The API is separately routed to its existing host-local service. Inspect the active route; do not change it during a frontend-only release.

Do not put private backend credentials in frontend JavaScript. Do not restart or replace the production API as part of a frontend-only release.

### Nginx origin headers and caching

The Docker image installs nginx.conf as the Nginx server configuration and security-headers.conf as an include file.

Origin security headers currently include:

- X-Content-Type-Options: nosniff
- Referrer-Policy: strict-origin-when-cross-origin
- X-Frame-Options: SAMEORIGIN
- Permissions-Policy: camera=(), microphone=(), geolocation=()

HSTS is not set in security-headers.conf. Cloudflare supplies the public website HSTS header.

Caching behavior:

- HTML and sw.js: no-cache / no-store revalidation.
- manifest.webmanifest: application/manifest+json and no-cache.
- CSS and JavaScript: no-cache.
- Images and fonts: public max-age of 604800 seconds (7 days).
- ads.txt, robots.txt and sitemap.xml: no-cache.
- Hidden files are denied except the .well-known path.

The Permissions-Policy currently disables camera access. Review this intentionally before changing it because browser-based scanning features may have camera-related requirements; do not silently broaden browser permissions.

## 3. Repository and deployment files

- Dockerfile: multi-stage Nginx image build.
- .dockerignore: excludes Git metadata, backups, test/development material and deployment configuration from the public static-file payload.
- nginx.conf: Nginx routes, MIME types, compression and cache policy.
- security-headers.conf: origin security headers.
- assets/config.js: public API base URL and frontend integration settings.
- render.yaml: legacy Render static-site manifest; it is not the live production deployment target.
- compose.yml: local/test frontend service; inspect its port mapping. It is not the production service definition.
- CNAME: retained for the legacy GitHub Pages custom-domain configuration. Current DNS points the website to the VPS, not GitHub Pages.

The production Docker build is run from the repository root:

~~~bash
: "${RELEASE_TAG:?Set a unique release tag first}"
docker build -f Dockerfile -t "easypdf-frontend:${RELEASE_TAG}" .
~~~

Do not serve the repository root directly. The Nginx image copies the static site into /usr/share/nginx/html and keeps the Nginx configuration files outside the public website directory.

## 4. Controlled frontend deployment procedure

Run from the approved release worktree on the VPS. Its host-local path is intentionally omitted from this repository. Set RELEASE_WORKTREE to that verified path before running the commands below.

The current release branch is integration/vps-production-20261224. Before deploying, confirm the intended commit has been reviewed and pushed to GitHub.

### A. Verify source and tests

~~~bash
: "${RELEASE_WORKTREE:?Set the approved release worktree path first}"
cd "$RELEASE_WORKTREE"
git status --short --branch
git rev-parse HEAD
python3 tests/smoke_test.py
git diff HEAD --check
~~~

Do not deploy from a dirty worktree or from an unrelated branch. Do not use git reset --hard, git clean, or git pull without first inspecting local work and the target commit.

### B. Build a uniquely tagged image

Use a new release tag rather than overwriting the currently running image:

~~~bash
: "${RELEASE_TAG:?Set a unique release tag first}"
docker build -f Dockerfile -t "easypdf-frontend:${RELEASE_TAG}" .
~~~

Check that the build succeeds. The production assets/config.js must point to https://api.easypdf.co.in, not a localhost, staging, or preview API.

### C. Start a replacement on a free loopback port

Choose and check a free localhost port before starting the container. Do not bind the static frontend to 0.0.0.0.

Example only (confirm the port is free and choose unique names/tags first):

~~~bash
: "${RELEASE_CONTAINER:?Set a unique replacement container name}"
: "${RELEASE_TAG:?Set the built image release tag}"
: "${RELEASE_PORT:?Set a verified free loopback port}"

case "$RELEASE_PORT" in
  ''|*[!0-9]*) echo "Invalid RELEASE_PORT"; exit 1 ;;
esac
if [ "$RELEASE_PORT" -lt 1024 ] || [ "$RELEASE_PORT" -gt 65535 ]; then
  echo "RELEASE_PORT must be between 1024 and 65535"; exit 1
fi
if docker container inspect "$RELEASE_CONTAINER" >/dev/null 2>&1; then
  echo "STOP: replacement container name already exists"; exit 1
fi
docker image inspect "easypdf-frontend:${RELEASE_TAG}" >/dev/null

if docker ps --format '{{.Ports}}' | grep -Fq ":${RELEASE_PORT}->"; then
  echo "STOP: Docker already publishes this port"; exit 1
fi
if ss -H -ltn "sport = :${RELEASE_PORT}" | grep -q .; then
  echo "STOP: a TCP listener already uses this port"; exit 1
fi

# Docker's publish operation is the final authority if a race occurs.
docker run -d \
  --name "$RELEASE_CONTAINER" \
  --restart unless-stopped \
  --publish "127.0.0.1:${RELEASE_PORT}:80" \
  "easypdf-frontend:${RELEASE_TAG}"
~~~

Wait for the Docker health check to report healthy, then test the replacement directly:

~~~bash
: "${RELEASE_CONTAINER:?Set the replacement container name}"
: "${RELEASE_PORT:?Set the replacement loopback port}"
docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$RELEASE_CONTAINER"
curl -fsSI "http://127.0.0.1:${RELEASE_PORT}/"
curl -fsS "http://127.0.0.1:${RELEASE_PORT}/assets/config.js" |
  grep -F 'const API = "https://api.easypdf.co.in"'
curl -fsSI "http://127.0.0.1:${RELEASE_PORT}/manifest.webmanifest"
~~~

Also test representative tool routes, legal pages, service worker, robots.txt, ads.txt and sitemap.xml.

### D. Switch the Traefik upstream atomically

Set FRONTEND_ROUTE_FILE to the verified active frontend route file. Its host-local path is intentionally omitted.

~~~bash
: "${FRONTEND_ROUTE_FILE:?Set the verified active frontend route file}"
test -f "$FRONTEND_ROUTE_FILE"
cp -a "$FRONTEND_ROUTE_FILE" "$FRONTEND_ROUTE_FILE.bak.$(date -u +%Y%m%dT%H%M%SZ)"
~~~

Change only the frontend service's upstream URL to the newly tested loopback port. Preserve:

- Host rules for apex and www.
- websecure entrypoint.
- letsencrypt certificate resolver.
- No HSTS middleware on this router.

Write the replacement to a temporary file in the same directory, validate the YAML, then rename it over the active route file. Traefik's file provider watches the directory. Do not restart Traefik for an ordinary dynamic route change.

### E. Verify after the route switch

Check all of the following before considering the release complete:

~~~bash
curl -fsSI https://easypdf.co.in/
curl -fsSI https://www.easypdf.co.in/
curl -fsS https://api.easypdf.co.in/health
curl -fsS https://easypdf.co.in/assets/config.js | grep 'const API ='
~~~

Check representative PDF tool routes and essential assets. Confirm public apex and www responses use HTTPS, that the certificate is valid, and that there is exactly one Strict-Transport-Security header on each public website hostname.

Run browser tests for actual file upload, conversion, preview and download workflows. HTTP 200 for a tool page verifies that the page is served; it does not prove that a PDF conversion workflow succeeds.

### F. Keep rollback available

Keep the previous frontend container and image until the replacement has passed browser and server workflow tests.

To roll back, restore the backed-up production Traefik route or change its frontend upstream back to the previous healthy loopback port. Apply the route file atomically and recheck the public homepage and API. Do not stop or modify the API container during a frontend rollback.

Do not run docker compose down, docker system prune, or broad container cleanup on this VPS as part of a frontend release.

## 5. DNS and TLS changes

DNS changes are not part of routine frontend deployments.

If an origin/DNS migration is specifically required:

1. Record the current Cloudflare DNS values first.
2. Change only the intended website records. Preserve API, staging and email records.
3. Confirm public DNS and direct-origin HTTP reachability on port 80.
4. Confirm Traefik can complete HTTP-01 validation and issue certificates for both apex and www.
5. Verify certificate chain and hostname validation directly against the VPS.
6. Keep Cloudflare at Full (strict).
7. Recheck public HTTPS responses and the single HSTS header.

Historical GitHub Pages DNS targets are intentionally omitted. Before any DNS rollback, inspect the current DNS zone and verify the previous hosting configuration and certificate. Do not infer rollback targets from this document.

## 6. Verification commands

Basic production checks:

~~~bash
# Frontend and www
curl -fsSI https://easypdf.co.in/
curl -fsSI https://www.easypdf.co.in/

# API health (GET; a HEAD request may return 405)
curl -fsS https://api.easypdf.co.in/health

# Public API configuration
curl -fsS https://easypdf.co.in/assets/config.js | grep 'const API ='

# Public HSTS header count
for host in easypdf.co.in www.easypdf.co.in; do
  echo "--- $host ---"
  curl -fsSI "https://$host/" |
    awk 'BEGIN { IGNORECASE=1 } /^strict-transport-security:/ { count++; print } END { print "HSTS count:", count; if (count != 1) exit 1 }'
done

# Current frontend container
: "${CURRENT_FRONTEND_CONTAINER:?Set the exact live frontend container name from docker ps}"
docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$CURRENT_FRONTEND_CONTAINER"
~~~

For a full release, also run the repository smoke test and browser-based workflow checks documented above.

## 7. Legacy hosting notes

GitHub Pages and Render are not the current production frontend origin. The Cloudflare apex and www records currently route to the Hostinger VPS. The repository retains a CNAME file and a Render static-site manifest for historical/fallback purposes.

Do not push directly to main or change the live deployment branch as an unreviewed shortcut. Use a reviewed feature/release branch and a pull request. Keep the VPS working copy and GitHub commit history aligned after a deployment.

## 8. Security and operational cautions

- Never commit .env files, private API keys, ACME private keys, certificates, or server credentials.
- Never expose a backend secret in assets/config.js.
- Do not publish Nginx or security-header configuration into the web root.
- Keep the frontend bound to loopback behind Traefik.
- Preserve the API and staging routes when changing the frontend route.
- Back up dynamic Traefik route files before edits.
- Do not remove old images/containers until rollback is no longer needed.
- Do not change Cloudflare HSTS or TLS settings without verifying certificate coverage and public response headers.
