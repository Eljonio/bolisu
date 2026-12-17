# Postmortem 01: monitoring died during a load test

2026-12-17, local cluster. Nobody is blamed here, the limits were set by guesswork.

**Impact.** Dashboards, logs and alerts were gone for 40 seconds or more at the worst moment, the 100,000 user tier. The application kept working. No user was affected, the product is not open yet. In production this would have meant an outage nobody is told about.

## Timeline, UTC

| Time           | Event                                                                                |
| -------------- | ------------------------------------------------------------------------------------ |
| 17:38          | First load series starts. Monitoring uses 580 MB of its 2 GB                         |
| 17:44:00       | 1,459 MB at 25,000 users                                                             |
| 17:46:15       | 1,536 MB at 75,000 users                                                             |
| 17:47:02       | The container has just restarted. The record of why is gone, most likely also memory |
| 17:47:21       | Killed for exceeding its memory limit, 19 seconds after that start                   |
| 17:47:43       | Third start, stays up                                                                |
| ~17:49         | Found by hand in the pod list. No alert                                              |
| 17:50          | The application is released with 10% of requests traced                              |
| 17:54 to 17:59 | Second load series. Memory peaks at 1,946 MB. No restart                             |

## Why

1. The container was killed because it went over 2 GB.
2. It held traces of every request: several hundred a second, each with one step per database query.
3. Tracing everything was the default, right for a handful of developers and never checked under load.
4. Nobody noticed at once, because alerts live inside the thing that died.

## What went well

- The API does not wait for the monitoring, so requests were not affected.
- Data on disk survived the restarts. The dashboard still shows the first series.

## What to change

| Action                                                                             | Status                                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Trace 10% of requests outside development                                          | Done, [#43](https://github.com/Eljonio/bolisu/pull/43) |
| A runbook for dead monitoring                                                      | Done, [RUNBOOKS](RUNBOOKS.md)                          |
| More headroom: 1,946 of 2,048 MB is too close. Memory limit raised to 3 GB         | Done, not load tested                                  |
| A check from outside the cluster that reports when the monitoring itself is silent | Open                                                   |
