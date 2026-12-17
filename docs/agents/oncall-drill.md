# On-call drill, 2026-12-17

Local cluster. The database was switched off while a probe kept asking for a list of groups. The responder read Grafana with a viewer token. An attempt to write with the same token was refused with 403.

| Step                   | Time, UTC                                 |
| ---------------------- | ----------------------------------------- |
| Database stopped       | 18:24:32                                  |
| "API is down" fires    | 18:25:20                                  |
| The report is complete | by 18:25:32, 60 seconds after the failure |

Target: under two minutes. The report went to the terminal, because the Telegram token and the Gemini key are pending. So the delivery to a phone and the diagnosis by a model are **not proven**.

## What it sent

```text
API is down
The readiness check has failed for a minute.
С 2026-12-17T18:25:20.000Z

Диагноза нет: модель недоступна. Ниже факты.

5xx by endpoint
  500 /v1/groups: 14 per minute
slowest endpoints, p95
  /v1/groups: 4797 ms
  /v1/session: 10 ms
  /v1/groups/:groupId: 9 ms
API pods
  all: 4
requests waiting for a database connection
  all: 0
API log, warnings and errors
  12 x request failed: server login has been failing, cached error: connect failed (server_login_retry)
  7 x request failed: server login has been failing, cached error: password authentication failed for user "bolisu" (server_login_retry)
  1 x request failed: password authentication failed for user "bolisu"
last merged changes
  b4f8507 2026-12-17T18:25:26Z feat(auth): sign in with Google to keep groups on a new phone (Closes #51) (#54)
  0033433 2026-12-17T18:23:32Z docs: final presentation, three summaries, README status (Closes #27) (#52)
  4f3ddf7 2026-12-17T18:21:42Z docs(infra): restore drill, game day, postmortem, runbooks, cost (Closes #24, closes #25, closes #26) (#50)
```

Even without a model the cause is visible: the API runs, and every error is a failed connection to the database.

## What the first try got wrong

- It reported zero API pods, because it asked for a metric that is not collected and turned silence into 0. A missing number now says "none".
- Half of the log lines were from the connection pooler. Now only the API's own errors are shown, grouped and counted.
- The second try still counted pods that had been replaced minutes before, which is why the sample says 4 and not 2. The query now looks at the last minute only.
