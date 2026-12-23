################################################################################
# Stage 1: Build the Angular application
################################################################################
# The build's output is JavaScript, so it runs on the building machine's platform (no emulation)
FROM --platform=$BUILDPLATFORM node:26.5-alpine AS build

ARG BUILD_CONFIGURATION=production
ARG BUILD_BASE_HREF=/

ARG APP_TTRPG_DND__API_BASE_PATH=/ttrpg-dnd-api

WORKDIR /app

COPY package*.json ./

# RUN npm install
# TODO: change install methodology when off of angular rc tags
RUN npm install --legacy-peer-deps

COPY . .

RUN npx nx run dnd:build:${BUILD_CONFIGURATION} --base-href=${BUILD_BASE_HREF}
# the production build writes hidden source maps (for source-map-explorer on a local build); none are served
RUN find dist/apps/dnd/browser -name '*.map' -delete
################################################################################
# Stage 2: Serve the application with Nginx
################################################################################
FROM nginxinc/nginx-unprivileged:alpine

ENV NGINX_PORT=8080

WORKDIR /usr/share/nginx/html
# The base image's static files belong to root: remove them as root, then run as nginx (UID 101). The
# app's files stay read-only: the entrypoint writes its settings to /tmp/nginx.
USER root
RUN rm -rf ./*
USER 101
# TODO: use the following to say where the build lives?
# TODO: if so, update ~/deploy/nginx/templates/default.conf.template and ~/deploy/docker-entrypoint.sh
#   COPY --from=build /app/dist/apps/dnd/browser ./dnd/browser
COPY --from=build /app/dist/apps/dnd/browser .

WORKDIR /etc/nginx
COPY --from=build /app/apps/dnd/deploy/nginx/nginx.conf .
COPY --from=build /app/apps/dnd/deploy/nginx/templates ./templates

WORKDIR /
# executable as it's copied: as UID 101 a later chmod of a root-owned file isn't permitted
COPY --from=build --chmod=755 /app/apps/dnd/deploy/docker-entrypoint.sh /docker-entrypoint.sh

EXPOSE ${NGINX_PORT}
ENTRYPOINT [ "/docker-entrypoint.sh" ]
