# Engineering review

Run on 2026-12-17 with gstack `plan-eng-review`. Every row was observed in this repository, not imagined.

| Risk                                          | How it showed up                                                   | What was done                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Debts drift from expenses                     | Design question                                                    | Balances are computed from entries. A database trigger refuses entries that do not sum to zero |
| Double tap records an expense twice           | Parallel requests in a test                                        | Idempotency key per attempt, unique in the database                                            |
| Rate limit punishes a whole mobile network    | 18 of 50 browser runs failed with 429                              | Limit raised, then counted by the visitor's forwarded address                                  |
| Behind a tunnel every visitor has one address | Found while replacing the load balancer                            | The ingress reads the forwarded address, and only from the trusted network                     |
| A dead image passes the tests                 | The API did not start in a container                               | The pipeline starts the real images and walks the main flow                                    |
| A merge beats its own checks                  | PR #33 merged before images were checked                           | Image and chart checks became required                                                         |
| A release fails silently                      | The local script hid an import error, the old version kept running | Errors are printed. Remaining gap: the smoke test does not check the version                   |
| Gemini or Telegram is down                    | Fault injected in tests                                            | Timeout, retries with jitter, circuit breaker, manual entry keeps working                      |
| Optimal debt simplification is exponential    | Algorithm choice                                                   | Exact up to 15 open balances, greedy above that                                                |

## Accepted for now

- Signing in is a cookie. Losing it means losing the account until Google sign-in exists.
- A group's balance is recomputed from all its entries on each view. The load test decides whether this needs a stored total.
- One server. See [ADR 0002](../adr/0002-own-server.md).
