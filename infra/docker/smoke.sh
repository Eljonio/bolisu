#!/bin/sh
# Walks the core flow against a running stack. Usage: smoke.sh http://localhost:8088
set -eu
url=$1
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT
call() {
  method=$1; path=$2; shift 2
  curl -fsS --retry 10 --retry-delay 2 --retry-all-errors -b "$jar" -c "$jar" -X "$method" \
    -H "origin: $url" -H 'content-type: application/json' "$url$path" "$@"
}

call POST /v1/session -d '{"name":"Smoke"}' >/dev/null
group=$(call POST /v1/groups -d '{"name":"Smoke test","currency":"KZT"}' | sed -E 's/^\{"id":"([^"]+)".*/\1/')
call GET "/v1/groups/$group" | grep -q '"inviteToken"'
curl -fsS "$url/" | grep -q '<div id="root">'
# Installing to the home screen needs the manifest under its own type.
curl -fsSI "$url/manifest.webmanifest" | grep -qi '^content-type: application/manifest+json'
# The smoke group is deleted, so releases do not leave test groups in production.
call DELETE "/v1/groups/$group" >/dev/null
echo "smoke test passed for $url"
