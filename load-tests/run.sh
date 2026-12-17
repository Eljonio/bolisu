#!/bin/sh
# Runs one or more tiers and stores what users and the cluster saw.
# Usage: load-tests/run.sh <results directory> 1000 5000 ...
# The target must run with raised rate limits, see docs/load-testing/REPORT.md.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=$1; shift
ns=${NAMESPACE:-dev}
mkdir -p "$out"
sql() { kubectl -n "$ns" exec bolisu-db-1 -c postgres -- psql -d bolisu -tAc "$1"; }
sample() {
  set +e
  while :; do
    pods=$(kubectl -n "$ns" get deploy bolisu-api -o jsonpath='{.status.readyReplicas}')
    cpu=$(kubectl -n "$ns" top pods --no-headers 2>/dev/null | awk '
      $1 ~ /-api-/ { api += $2 } $1 ~ /-db-[0-9]+$/ { db += $2 } $1 ~ /pooler/ { pool += $2 }
      END { printf "%d %d %d", api, db, pool }')
    echo "$pods $cpu $(sql "select count(*) from pg_stat_activity where datname = 'bolisu'")"
    sleep 4
  done
}
for users in "$@"; do
  sample >"$out/$users.samples" 2>/dev/null &
  sampler=$!
  USERS=$users OUT="$out/$users.json" k6 run --quiet "$here/users.js" >"$out/$users.log" 2>&1 || true
  kill "$sampler" 2>/dev/null || true
  jq -s --rawfile s "$out/$users.samples" '
    ($s | split("\n") | map(select(length > 0) | split(" ") | map(tonumber? // 0))) as $rows |
    .[0] + { apiPods: ([$rows[][0]] | max), apiCpuMilli: ([$rows[][1]] | max),
      dbCpuMilli: ([$rows[][2]] | max), poolerCpuMilli: ([$rows[][3]] | max),
      dbConnections: ([$rows[][4]] | max) }' "$out/$users.json" >"$out/$users.tmp"
  mv "$out/$users.tmp" "$out/$users.json"
  rm "$out/$users.samples"
  jq -c '[.users, .protocolUsers, .rps, .p50, .p95, .p99, .errorRate, .lcpP95, .uiErrors, .apiPods, .apiCpuMilli, .dbCpuMilli, .dbConnections]' "$out/$users.json"
  sleep "${REST:-10}"
done
