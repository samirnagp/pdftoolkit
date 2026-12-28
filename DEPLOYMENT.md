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

### DNS

The website records currently point to the VPS:

| Name | Type | Target | Proxy |
|---|---|---|---|
| @ | A | [VPS address recorded privately] | Proxied |
| www | CNAME | easypdf.co.in | Proxied |
| api | A | [VPS address recorded privately] | DNS only |
| api-staging | A | [VPS address recorded privately] | DNS only |
| easypdf-staging | A | [VPS address recorded privately] | DNS only |

Other DNS records, including email authentication records, must be preserved. Do not replace the Cloudflare zone or edit unrelated TXT/MX records during frontend work.

### TLS

- Cloudflare SSL/TLS mode: Full (strict).
- Traefik manages the origin certificate using the existing Let's Encrypt resolver.
- HSTS is emitted at the Cloudflare edge for public requests. The origin `security-headers.conf` supplies the other frontend security headers and intentionally does not add a second HSTS policy. Verify the active Cloudflare edge policy before changing it.

### Traefik dynamic routes

The production frontend route file path is intentionally omitted. Inspect the active file-provider configuration before editing.

Illustrative route structure only; this is not the live configuration:

~~~yaml
http:
  routers:
    easypdf-frontend:
      rule: "Host(`easypdf.co.in`) || Host(`www.easypdf.co.in`)"
      entryPoints:
        - websecure
      tls:
        certResolver: letsencrypt
      service: easypdf-frontend
  services:
    easypdf-frontend:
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

The container is loopback-bound; it is not intended to receive direct public traffic. Traefik is the public ingress.

- Frontend configuration: assets/config.js. It maps only easypdf.co.in and www.easypdf.co.in to the production API; easypdf-staging.easypdf.co.in maps to the staging API. Unknown hosts, including Cloudflare Pages preview hostnames, deliberately receive an empty API base.
- Frontend upload limit: 25 MB; it must remain consistent with the backend limit.
- API health check: GET https://api.easypdf.co.in/health
- Production CORS allows https://easypdf.co.in and https://www.easypdf.co.in.
- The API is separately routed to its existing host-local service. Inspect the active route; do not change it during a frontend-only release.

Do not put private backend credentials in frontend JavaScript. Do not restart or replace the production API as part of a frontend-only release.

### Preview API isolation

The public assets/config.js selects the API from the browser hostname:
- easypdf.co.in and www.easypdf.co.in: production API.
- easypdf-staging.easypdf.co.in: staging API.
- All other hosts, including *.pages.dev and local development: no API configured.

Do not replace this host allowlist with a global production fallback. A preview must never route server-backed file jobs to the production API.

## 3. Repository and deployment files

The frontend repository contains the static website, tool pages, PWA shell and deployment configuration.

Important files:

- Dockerfile: production Nginx image build.
- nginx.conf: static routing, cache headers and MIME behavior.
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

~~~
: "${RELEASE_WORKTREE:?Set the approved release worktree path first}"
cd "$RELEASE_WORKTREE"
git status --short --branch
git rev-parse HEAD
python3 tests/smoke_test.py
node tests/service_worker_migration_test.js
~~~

Run the documented browser regression suite on a dedicated preview origin. Never run destructive browser-cache checks on production.

### B. Build an immutable image

Use a new release tag rather than overwriting the currently running image:

~~~
: "${RELEASE_TAG:?Set a unique release tag first}"
docker build -f Dockerfile -t "easypdf-frontend:${RELEASE_TAG}" .
~~~

Check that the build succeeds. The production assets/config.js must map the production hostname to https://api.easypdf.co.in, not a localhost, staging, or preview API.

### C. Start a candidate container on a verified free loopback port

Choose and check a free localhost port before starting the container. Do not bind a candidate container to all interfaces.

Example only (confirm the port is free and choose unique names/tags first):

~~~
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

~~~
: "${RELEASE_CONTAINER:?Set the replacement container name}"
: "${RELEASE_PORT:?Set the replacement loopback port}"
docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$RELEASE_CONTAINER"
curl -fsSI "http://127.0.0.1:${RELEASE_PORT}/"
curl -fsS "http://127.0.0.1:${RELEASE_PORT}/assets/config.js" |
  grep -F 'HOST === "easypdf.co.in"'
curl -fsS "http://127.0.0.1:${RELEASE_PORT}/assets/config.js" |
  grep -F 'https://api.easypdf.co.in'
curl -fsSI "http://127.0.0.1:${RELEASE_PORT}/manifest.webmanifest"
~~~

Also test representative tool routes, legal pages, service worker, robots.txt, ads.txt and sitemap.xml.

### D. Switch the Traefik upstream atomically

Set FRONTEND_ROUTE_FILE to the verified active frontend route file. Its host-local path is intentionally omitted.

~~~
: "${FRONTEND_ROUTE_FILE:?Set the verified active frontend route file}"
test -f "$FRONTEND_ROUTE_FILE"
cp -a "$FRONTEND_ROUTE_FILE" "$FRONTEND_ROUTE_FILE.bak.$(date -u +%Y%m%dT%H%M%SZ)"
~~~

Change only the frontend service's upstream URL to the newly tested loopback port. Preserve:

- Host rules for apex and www.
- websecure entrypoint.
- TLS resolver.
- Existing security middleware and headers.
- The separate API router and backend upstream.

Verify public HTTPS responses. If any critical test fails, restore the route-file backup.

### E. Post-deployment verification

Check:
- Homepage, tool pages and mobile navigation.
- Browser-based Edit, Merge, Split, Rotate, Images-to-PDF and Scan-to-PDF.
- Server-backed compression and conversion tools.
- Consent settings and legal pages.
- Service-worker installation, upgrade and offline shell behavior.
- robots.txt, ads.txt and sitemap.xml.
- No mixed content, JavaScript errors or unexpected API calls.

Do not change DNS, nameservers, TLS mode or backend configuration as part of a frontend-only release.

## 5. Rollback

Rollback is a frontend route change, not a backend rollback:

1. Restore the previous Traefik frontend route-file backup.
2. Confirm the file-provider has loaded the prior upstream.
3. Verify apex and www over HTTPS.
4. Leave the candidate container running until the rollback is verified.
5. Remove the unused candidate only after confirming the old production frontend is healthy.

Historical GitHub Pages DNS targets are intentionally omitted. Before any DNS rollback, inspect the current DNS zone and verify the previous hosting configuration and certificate. Do not infer rollback targets from this document.

## 6. Verification commands

~~~bash
# Public site
for host in easypdf.co.in www.easypdf.co.in; do
  curl -fsSI "https://$host/" | head
done

# Production API
curl -fsS https://api.easypdf.co.in/health

# Current frontend container
: "${CURRENT_FRONTEND_CONTAINER:?Set the exact live frontend container name from docker ps}"
docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$CURRENT_FRONTEND_CONTAINER"
~~~

For a full release, also run the repository smoke test and browser-based workflow checks documented above.
