# Load test report

2026-12-17, evening. **Not production.** Everything ran on one laptop: 8 threads, 16 GB, a k3d cluster, and the load generator next to it. Development work also ran on that laptop at the same time. The numbers show where this system bends first. They do not promise what a server will carry.

## In short

|                             | Before   | After                              |
| --------------------------- | -------- | ---------------------------------- |
| Highest tier within limits  | 10,000   | 10,000                             |
| p95 at 25,000               | 1,816 ms | 542 ms, just over the limit of 500 |
| Requests a second at 50,000 | 483      | 816                                |
| Failed requests at 100,000  | 26.6%    | 0%                                 |

Limits: p95 under 500 ms and errors under 1%.

## From users to load

Little's law: people in the system = arrivals a second × seconds each one stays. `N` users come during the peak hour and stay for 180 seconds, so virtual users = N × 180 / 3,600. At 100,000 that is 5,000.

A virtual user thinks for 3 to 8 seconds between actions. 60% read a group, 25% add an expense, 10% search the history, 5% settle and undo. Two real Chromium browsers click through the same pages in every tier. Each tier is a 20 second ramp and 40 seconds of load.

Code: [users.js](../../load-tests/users.js), [run.sh](../../load-tests/run.sh). Raw numbers: [results](results). Gemini and Telegram were switched off, so the test cost nothing.

## Before

| Users an hour | Virtual users + browsers | Requests/s | p50, ms | p95, ms | p99, ms | Errors |           LCP / FCP p95, ms | Browser errors | API pods | API CPU | DB CPU | DB connections | Cost an hour | Within limits |
| ------------: | -----------------------: | ---------: | ------: | ------: | ------: | -----: | --------------------------: | -------------: | -------: | ------: | -----: | -------------: | -----------: | :-----------: |
|         1,000 |                   50 + 2 |         21 |       4 |      15 |      26 |   0.0% |                   315 / 183 |             0% |        2 |    0.13 |   0.08 |              7 |       $0.005 |      yes      |
|         5,000 |                  250 + 2 |        104 |       4 |      17 |      33 |   0.0% |                   345 / 231 |             0% |        3 |    0.60 |   0.23 |             10 |       $0.018 |      yes      |
|        10,000 |                  500 + 2 |        206 |       4 |      24 |      51 |   0.0% |                   431 / 272 |             0% |        3 |    0.66 |   0.44 |             17 |       $0.025 |      yes      |
|        25,000 |                1,250 + 2 |        418 |     479 |   1,816 |   2,519 |   0.0% |                   585 / 399 |             0% |        3 |    1.40 |   0.97 |             21 |       $0.052 |    **no**     |
|        50,000 |                2,500 + 2 |        483 |   2,848 |   6,751 |   7,519 |   0.0% |                   758 / 531 |            50% |        3 |    1.77 |   0.98 |             21 |       $0.061 |    **no**     |
|        75,000 |                3,750 + 2 |        507 |   4,710 |  10,127 |  10,632 |  10.8% |                   665 / 477 |            75% |        3 |    1.89 |   0.97 |             21 |       $0.063 |    **no**     |
|       100,000 |                5,000 + 2 |        420 |   4,599 |  10,667 |  11,364 |  26.6% | not measured / not measured |           100% |        3 |    1.54 |   0.96 |             21 |       $0.055 |    **no**     |

## After

| Users an hour | Virtual users + browsers | Requests/s | p50, ms | p95, ms | p99, ms | Errors |           LCP / FCP p95, ms | Browser errors | API pods | API CPU | DB CPU | DB connections | Cost an hour | Within limits |
| ------------: | -----------------------: | ---------: | ------: | ------: | ------: | -----: | --------------------------: | -------------: | -------: | ------: | -----: | -------------: | -----------: | :-----------: |
|         1,000 |                   50 + 2 |         20 |       4 |      12 |      18 |   0.0% |                   294 / 193 |             0% |        2 |    0.15 |   0.05 |              4 |       $0.004 |      yes      |
|         5,000 |                  250 + 2 |        103 |       4 |      15 |      38 |   0.0% |                   345 / 196 |             0% |        3 |    0.59 |   0.20 |             12 |       $0.017 |      yes      |
|        10,000 |                  500 + 2 |        206 |       3 |      16 |      38 |   0.0% |                   459 / 272 |             0% |        3 |    0.61 |   0.37 |             14 |       $0.022 |      yes      |
|        25,000 |                1,250 + 2 |        506 |       8 |     542 |   1,492 |   0.0% |                   533 / 335 |             0% |        3 |    1.40 |   0.93 |             21 |       $0.052 |    **no**     |
|        50,000 |                2,500 + 2 |        816 |     482 |   1,960 |   2,829 |   0.0% |                   656 / 467 |             0% |        3 |    2.22 |   1.46 |             21 |       $0.081 |    **no**     |
|        75,000 |                3,750 + 2 |        785 |   2,125 |   5,380 |   6,518 |   0.0% |                   530 / 345 |            12% |        3 |    2.19 |   1.46 |             21 |       $0.081 |    **no**     |
|       100,000 |                5,000 + 2 |        688 |   1,742 |   4,933 |   6,178 |   0.0% | not measured / not measured |   not measured |        3 |    1.72 |   1.06 |             21 |       $0.059 |    **no**     |

CPU is in cores, the highest value seen. Cost an hour is an estimate: the share of a 4 vCPU server at an assumed $60 a month that the API, the pooler and the database used.

![Dashboard during both runs](dashboard-after.png)

Both runs on one dashboard, local time. Left hump: before. Right hump: after. "Waiting" in database connections is the queue inside the API.

## Bottlenecks

|   # | What was seen                                                                                                                              | Cause                                                                                                | Change                                                                                                                                        | Effect                                                      |
| --: | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
|   1 | Database CPU at its limit of 1 core from 25,000 users. One query took 26% of database time, 71,626 calls                                   | Opening a group made several round trips, and every request rewrote "last active"                    | One query per group view, a cheap membership check, activity written once a day per person ([#42](https://github.com/Eljonio/bolisu/pull/42)) | Measured together with 2 and 3                              |
|   2 | Same as 1                                                                                                                                  | The limit itself                                                                                     | Database limit raised from 1 to 2 cores for the second run                                                                                    | Measured together with 1 and 3                              |
|   3 | Monitoring was killed for memory at 17:47:21 UTC                                                                                           | Every request left a full trace                                                                      | 10% of requests are traced ([postmortem](../infra/postmortem-01.md))                                                                          | Monitoring survived the second run, but reached 1.9 of 2 GB |
|   4 | From 50,000 users requests a second stop growing. Up to 3,000 requests wait for a database connection, the busiest API process is 85% busy | 20 connections and 3 API pods are fully used, while the database still has a quarter of its CPU free | None yet. Try 40 connections and 6 pods, the production values                                                                                | Not measured                                                |

Changes 1 to 3 were released together, so their shares cannot be told apart. The laptop shares its 8 threads with the load generator and its own CPU was not recorded, so part of the limit may be the laptop itself.

## What these numbers do not show

- At 100,000 the browsers did not finish loading a page, in either run. Zero failed API requests does not mean the site was usable there: half of the answers took longer than 1.7 seconds.
- The autoscaler was capped at 3 API pods. Production allows 6.
- Rate limits were raised for the test, otherwise one machine cannot play thousands of people.
- Forty seconds of load does not reveal slow leaks.
- Cloudflare and the network between a phone and the server were not part of the path.

## Next

Repeat on the server with the generator on another machine, recording the CPU of the host. Until then plan for 10,000 users an hour, not more.
