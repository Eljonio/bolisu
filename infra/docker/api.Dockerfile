FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/ledger/package.json packages/ledger/
COPY packages/contract/package.json packages/contract/
RUN npm ci --omit=dev --ignore-scripts -w @bolisu/api

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY packages ./packages
COPY apps/api ./apps/api
COPY docs/specs/openapi.yaml ./docs/specs/openapi.yaml
USER 1000:1000
EXPOSE 3000
CMD ["node", "--import", "./apps/api/src/telemetry.ts", "apps/api/src/server.ts"]
