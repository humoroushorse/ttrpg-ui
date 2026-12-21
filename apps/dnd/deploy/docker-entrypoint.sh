#!/bin/sh
set -eu
# Everything written at startup goes to /tmp/nginx: the image's own files are read-only in the cluster.
# AUTH_BASE_URL defaults to the API's path: go_dnd forwards /auth/ to go_auth.
: "${AUTH_BASE_URL:=$APP_TTRPG_DND__API_BASE_PATH}"
export AUTH_BASE_URL
mkdir -p /tmp/nginx
envsubst '
  ${APP_TTRPG_DND__API_BASE_PATH}
  ${APP_TTRPG_DND_SPELL__API_BASE_PATH}
' < /etc/nginx/templates/default.conf.template > /tmp/nginx/default.conf
envsubst '
  ${APP_TTRPG_DND__API_BASE_PATH}
  ${AUTH_BASE_URL}
' < /usr/share/nginx/html/assets/app.config.template.json > /tmp/nginx/app.config.json
exec nginx -g 'daemon off;'
