---

name: incident-triage
description: Finds the cause of a Bolisu alert from metrics, logs, traces and recent merges without changing anything. Use when an alert fires, when people report that the site is slow or down, or when writing a postmortem.
---

# Incident triage

## Steps

1. Write down the time in UTC before looking at anything. Every later step uses it.
2. Open the "Bolisu: requests and resources" dashboard from 15 minutes before that time.
3. Follow the first row that matches:

| What the dashboard shows                        | Where to look next                                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| API reachable is "No", pods exist               | Pod events and the last log lines before the restart                                            |
| Errors on one route                             | Loki: `{k8s_namespace_name="prod"} \| json \| level >= 50`, take a `trace_id`, open it in Tempo |
| Slow everywhere, connections waiting above zero | The database: CPU at its limit, then `pg_stat_statements` by total time                         |
| Slow everywhere, event loop above 80%           | CPU in the API itself, usually a new loop over entries                                          |
| Everything stopped at once, dashboards included | The node: memory, disk, power                                                                   |

4. Compare the start with the last merges: `git log --since='2 hours ago' --format='%h %cI %s' origin/main`. A change is a suspect only if it was released before the start.
5. State the cause with the fact that proves it. If no fact does, write "unknown" and what would show it.

## Do not

- Restart, scale or roll back during triage. Propose it, a person decides.
- Paste names, tokens or log lines with personal data into the report.
