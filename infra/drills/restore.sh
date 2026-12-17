#!/bin/sh
# Proves that a backup restores: backs up, writes more, destroys nothing, restores a second cluster
# to the newest archived moment and compares both. Usage: infra/drills/restore.sh [namespace]
set -eu
ns=${1:-dev}
source=bolisu-db
copy=bolisu-restore
stamp=$(date +%s)
sql() { kubectl -n "$ns" exec "$1-1" -c postgres -- psql -d bolisu -v ON_ERROR_STOP=1 -tAc "$2"; }
now() { date -u +%H:%M:%S; }
# Equal fingerprints mean the same postings in the same entries.
print="select count(*) || ' postings, ' || count(distinct entry_id) || ' entries, sum ' || coalesce(sum(amount), 0) ||
  ', md5 ' || coalesce(md5(string_agg(entry_id::text || member_id::text || amount::text, ',' order by entry_id, member_id, amount)), '-') from postings"

echo "$(now) backup requested"
kubectl -n "$ns" create -f - >/dev/null <<YAML
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata: { name: drill-$stamp }
spec: { cluster: { name: $source } }
YAML
kubectl -n "$ns" wait --for=jsonpath='{.status.phase}'=completed "backup/drill-$stamp" --timeout=10m >/dev/null
echo "$(now) backup completed"

# Written after the backup, so only the archived log can bring it back.
sql "$source" "create table if not exists drill_marker (at bigint); insert into drill_marker values ($stamp)" >/dev/null
expected=$(sql "$source" "$print")
sql "$source" "select pg_switch_wal()" >/dev/null
echo "$(now) marker $stamp written, source has $expected"
sleep 20

started=$(date +%s)
echo "$(now) restore started"
destination=$(kubectl -n "$ns" get cluster "$source" -o jsonpath='{.spec.backup.barmanObjectStore}')
image=$(kubectl -n "$ns" get cluster "$source" -o jsonpath='{.spec.imageName}')
size=$(kubectl -n "$ns" get cluster "$source" -o jsonpath='{.spec.storage.size}')
jq -n --argjson store "$destination" --arg image "$image" --arg size "$size" --arg copy "$copy" --arg source "$source" '{
  apiVersion: "postgresql.cnpg.io/v1", kind: "Cluster", metadata: { name: $copy },
  spec: { instances: 1, imageName: $image, storage: { size: $size },
    bootstrap: { recovery: { source: $source } },
    externalClusters: [{ name: $source, barmanObjectStore: $store }] } }' | kubectl -n "$ns" create -f - >/dev/null
kubectl -n "$ns" wait --for=condition=Ready "cluster/$copy" --timeout=15m >/dev/null
echo "$(now) restored in $(($(date +%s) - started)) s"

actual=$(sql "$copy" "$print")
marker=$(sql "$copy" "select count(*) from drill_marker where at = $stamp")
broken=$(sql "$copy" "select count(*) from (select entry_id from postings group by entry_id having sum(amount) <> 0) b")
echo "restored copy has $actual"
echo "marker written after the backup: $marker, entries that do not sum to zero: $broken"
kubectl -n "$ns" delete cluster "$copy" --wait=false >/dev/null
sql "$source" "drop table drill_marker" >/dev/null
[ "$expected" = "$actual" ] && [ "$marker" = 1 ] && [ "$broken" = 0 ] && echo PASSED || { echo FAILED; exit 1; }
