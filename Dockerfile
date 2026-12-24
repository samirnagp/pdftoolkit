FROM nginx:1.30.9-alpine AS site

WORKDIR /site
COPY . /site/

# Keep runtime configuration outside the public website directory.
RUN rm -f /site/nginx.conf /site/security-headers.conf

FROM nginx:1.30.9-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/conf.d/security-headers.conf
COPY --from=site /site/ /usr/share/nginx/html/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
