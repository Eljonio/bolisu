# Game day, 2026-12-17

Where: local cluster. A probe asked for a signed-in person's list of groups four times a second, so each question had to reach the database. Tool: [probe.ts](../../infra/drills/probe.ts).

## Results

| Failure         | Setup                            | Requests | Failed | Outage                                   |
| --------------- | -------------------------------- | -------: | -----: | ---------------------------------------- |
| API pod killed  | One pod, the development setting |      160 |     16 | 3.8 s                                    |
| API pod killed  | Two pods, the production setting |      120 |  **0** | **none**                                 |
| Database killed | Before the fix                   |      299 |    147 | 36.6 s, 46 answers said "not signed in"  |
| Database killed | After the fix                    |      299 |    138 | 34.3 s, all of them honest server errors |

Nobody helped in any of the four runs. The cluster restarted everything by itself.

## What we expected and what we got

**API pod.** Expected no effect. With one pod that was wrong, so production never runs fewer than two.

**Database.** Expected about a minute of errors. The time was better, the errors were worse: for the first 12 seconds the API said the person was not signed in. Someone would have seen the welcome form and could have created a second account. The routing library turns any failure of the session check into 401. Issue [#46](https://github.com/Eljonio/bolisu/issues/46), fixed in [#47](https://github.com/Eljonio/bolisu/pull/47) with a test that failed first.

## What remains

- The database has a single copy, so its restart is always an outage of about 35 seconds. A replica would shorten it and needs a second server to be worth it.
- Killing a pod by force is gentler than losing the server. That has not been tried.
