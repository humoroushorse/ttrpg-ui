################################################################################
# Stage 1: Build the Angular application
################################################################################
# The build's output is JavaScript, so it runs on the building machine's platform (no emulation)
FROM --platform=$BUILDPLATFORM node:26.5-alpine AS builder
ARG BUILD_BASE_HREF=/
WORKDIR /app
COPY package*.json ./
RUN npm ci --legacy-peer-deps
COPY . .
RUN npx nx build sprint-management --configuration=production --baseHref="${BUILD_BASE_HREF}"

################################################################################
# Stage 2: Run Node.js SSR server
################################################################################
FROM node:26.5-alpine

# Create non-root user
RUN addgroup -g 101 -S appgroup && \
    adduser -u 101 -S appuser -G appgroup

WORKDIR /app

# Installed as root, then run as 101: /app belongs to root, so 101 can't create node_modules in it, and
# the server only reads these files (the pod's root filesystem is read-only).
COPY --from=builder /app/dist/apps/sprint-management ./
COPY --from=builder /app/package*.json ./
RUN npm ci --legacy-peer-deps --omit=dev --ignore-scripts && npm cache clean --force

USER 101

ENV PORT=4204
ENV NODE_ENV=production

EXPOSE 4204

CMD ["node", "server/server.mjs"]
