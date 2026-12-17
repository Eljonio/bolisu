# Infrastructure cost

Calculated on 2026-12-17. Only the domain has been paid for: the server is not running.

## What one server costs

| Item                                 |           Idle | During a load test | Note                                                                             |
| ------------------------------------ | -------------: | -----------------: | -------------------------------------------------------------------------------- |
| Server, 4 vCPU / 8 GB                |             $0 |                 $0 | A virtual machine on hardware the team already has access to                     |
| The same server rented in Kazakhstan |           ~$60 |               ~$60 | **Assumption**, the price used in [unit economics](../product/unit-economics.md) |
| Cloudflare: DNS, TLS, tunnel         |             $0 |                 $0 | Free plan                                                                        |
| Images (GHCR) and CI minutes         |             $0 |                 $0 | Free for a public repository                                                     |
| Backups in object storage            |       under $1 |           under $1 | A few GB, 14 days kept                                                           |
| Domain `bolisu.kz`                   | 9,590 ₸ a year |     9,590 ₸ a year | Renewal price shown by the registrar, PS.kz                                      |
| Gemini                               |             $0 |                 $0 | No key yet. Load tests never call it                                             |

A fixed server costs the same idle and at its peak. That is the trade: no surprise bill, and no room above its limit.

## What limits the spending

| Limit                                    | Where                              |
| ---------------------------------------- | ---------------------------------- |
| At most 3 API pods in dev, 6 in prod     | `api.replicas` in the chart values |
| CPU and memory limits on every container | Chart values                       |
| 20 receipt photos a day per person       | API                                |
| $5 per orchestrator run, 3 attempts      | `agents/orchestrator/nodes.ts`     |
| 10% of requests leave a trace            | `traceShare`                       |

## If it moves to a cloud

| Choice                                                 | Saves                                | Risk                                                                                |
| ------------------------------------------------------ | ------------------------------------ | ----------------------------------------------------------------------------------- |
| API and web pods on spot nodes                         | Providers list spot at 60 to 90% off | A node can vanish in seconds. There are always two API pods, and they keep no state |
| The database stays on a regular node                   | Nothing                              | Losing it stops everything                                                          |
| Dev switched off at night                              | About two thirds of its hours        | None                                                                                |
| Load generator on a spot node for the hour of the test | Most of its price                    | The test may need a second run                                                      |

## $ per feature

No orchestrator run has been live, so there is no number. `node agents/orchestrator/run.ts --costs` prints it once there is.
