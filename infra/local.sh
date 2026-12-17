#!/bin/sh
# Builds both images under a fresh tag and releases them to the local k3d cluster.
# Usage: infra/local.sh [extra helm arguments]
set -eu
cd "$(dirname "$0")/.."
cluster=${CLUSTER:-bolisu}
url=${PUBLIC_URL:-http://localhost:8089}
tag="local-$(date +%s)"
docker compose build --quiet api web
for name in api web; do docker tag "bolisu-$name:local" "bolisu-$name:$tag"; done
k3d image import "bolisu-api:$tag" "bolisu-web:$tag" -c "$cluster" >/dev/null 2>&1
docker rmi "bolisu-api:$tag" "bolisu-web:$tag" >/dev/null
helm upgrade --install bolisu infra/helm/bolisu --namespace dev --create-namespace \
  --set host=localhost --set publicUrl="$url" --set image.tag="$tag" \
  --rollback-on-failure --wait --timeout 6m "$@" >/dev/null
infra/docker/smoke.sh "$url"
