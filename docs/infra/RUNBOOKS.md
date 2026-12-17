# Runbooks

Set the namespace first: `export NS=prod`. Every section starts with what a person sees. Roll back first, look for the cause second.

**Roll back a release:** `helm -n $NS history bolisu`, then `helm -n $NS rollback bolisu <revision> --wait`. Migrations only add, so the previous version works with the newer schema.

## 1. The API is down

Alert: "API is down". The page opens, every action fails.

1. `kubectl -n $NS get pods` and `kubectl -n $NS describe pod <api pod> | tail -20`
2. Act on what you see:

| Pods                                                         | Cause                           | Do                                                    |
| ------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------- |
| `ImagePullBackOff`, `CrashLoopBackOff` right after a release | The release                     | Roll back                                             |
| `Running`, not ready                                         | The database does not answer    | Runbook 2                                             |
| `OOMKilled`                                                  | Memory limit of 384 MiB         | Roll back, then look for the request in the traces    |
| No pods                                                      | Scaled to zero or an empty node | `kubectl -n $NS scale deploy/bolisu-api --replicas=2` |

Done when `curl -fsS https://<domain>/readyz` answers and the alert clears.

## 2. The database does not answer

Alerts: "API is down" or "Errors above 1%". Logs: connection errors.

1. `kubectl -n $NS get cluster,pods -l cnpg.io/cluster=bolisu-db`
2. The pod is restarting: wait. The operator brings it back, see the [game day](game-day.md) for how long it takes. Do not delete the volume.
3. The disk is full: raise `database.storage` in the values and release. Volumes can only grow.
4. The data is damaged or lost: restore into a new cluster, see the [restore drill](backup-restore-drill.md). Keep the broken one until the copies are compared.

Done when `/readyz` answers and `.claude/skills/ledger-review/check.sh` finds no violation.

## 3. Everything is slow

Alert: "p95 above 500 ms".

1. On the dashboard compare database CPU, connections waiting and API CPU.
2. Database CPU at its limit: find the query.

```sh
kubectl -n $NS exec bolisu-db-1 -c postgres -- psql -d bolisu -c \
  "select calls, round(total_exec_time) ms, left(query, 100) from pg_stat_statements order by 2 desc limit 5"
```

3. It started with a release: roll back. Otherwise raise `database.resources.limits.cpu`. [Load tests](../load-testing/REPORT.md) show what each limit can carry.
4. API CPU at its limit and the maximum of pods is running: raise `api.replicas.max`, if the node has free CPU.

## 4. Gemini or Telegram does not answer

People see "try again later" on a receipt photo, or the bot is silent. Expenses can still be typed in, so this is not urgent.

1. Logs: `{k8s_namespace_name="prod"} |= "provider_unavailable"`
2. Check the provider's status page. After five failures in a row calls stop for 30 seconds by themselves.
3. Answers 401 or 403: the key was revoked or ran out of money. Put a new one into the secret `bolisu-keys` and run `kubectl -n $NS rollout restart deploy/bolisu-api`.
4. It costs more than expected: remove `GEMINI_API_KEY` from the secret and restart. The photo button disappears, the rest works.

## 5. The monitoring is down

Dashboards do not open, or no alert came although the site is down. **Until it is back nobody gets alerts.**

1. `kubectl -n observability get pods`, then `describe` the pod `lgtm-0`
2. `OOMKilled`: lower `traceShare` in the application's values first, then raise the memory limit. See [postmortem 01](postmortem-01.md).
3. The disk is full: traces are the largest. Delete `/data/tempo` in the pod, metrics and logs stay.
4. Meanwhile check the site by hand every five minutes: `curl -fsS https://<domain>/readyz`

## Suspected leak of a key

1. Revoke it at the provider before anything else.
2. Create a new one, update the secret, restart the API.
3. `gitleaks git .` to see whether it is in the history. A revoked key in the history is harmless, so do not rewrite `main`.
