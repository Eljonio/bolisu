#!/bin/sh
# Finds stored data that breaks a money rule. Read-only. Usage: check.sh <database url>
set -eu
bad=$(psql "$1" -v ON_ERROR_STOP=1 -tA <<'SQL'
begin read only;
select 'entry does not sum to zero: ' || entry_id from postings group by entry_id having sum(amount) <> 0;
select 'entry has no postings: ' || e.id from entries e left join postings p on p.entry_id = e.id where p.entry_id is null;
select 'mixed currencies: ' || e.id from entries e join postings p on p.entry_id = e.id where p.currency <> e.currency;
select 'reversal differs from its original: ' || r.id
  from entries r join entries o on o.id = r.reverses_id
  where r.amount <> o.amount or r.currency <> o.currency or r.group_id <> o.group_id;
commit;
SQL
)
bad=$(printf '%s\n' "$bad" | grep -vE '^(BEGIN|COMMIT)?$' || true)
[ -z "$bad" ] && echo ok || { printf '%s\n' "$bad"; exit 1; }
