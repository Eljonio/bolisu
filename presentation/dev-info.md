# Development

```mermaid
flowchart LR
  A[Issue] --> B[Contract: openapi.yaml] --> C[Failing test] --> D[Code] --> E[CI: 6 jobs] --> F[Pull request] --> G[main]
```

Every change after the first commit went through an issue and a pull request with its proof.

## What is proven, and where

| Claim                                             | Proof                                                                  |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| Money never appears or disappears                 | Property tests on random groups, and a database check at commit        |
| Two taps make one entry                           | Race tests against a real PostgreSQL                                   |
| Outsiders see nothing                             | Access tests for each route                                            |
| The contract, the API and the page agree          | `contract-drift` skill, runs in CI                                     |
| A database failure does not look like signing out | Found by breaking it, [#47](https://github.com/Eljonio/bolisu/pull/47) |

## External services

| Service        | Use                                  | When it fails                                                          |
| -------------- | ------------------------------------ | ---------------------------------------------------------------------- |
| Gemini         | Reads the total from a receipt photo | Bounded wait, retries, then a pause. The person types the amount       |
| Telegram       | Adds expenses from a chat            | Signed webhook, a repeated update is ignored                           |
| Google sign-in | Brings a person back on a new phone  | Two attempts, then the home page says so. Entering by name still works |

All three are tested against local fakes. **None has been called live**, the keys are pending.

## Agents

A graph turns a message into a pull request, with limits on attempts and money. [How it works](../docs/agents/ORCHESTRATOR.md), [skills](../docs/agents/SKILLS_INVENTORY.md).

| Required                                           | State                                                                                               |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Orchestrator with budgets, saved state and a trace | Built, seven tests with a fake agent                                                                |
| A feature requested from a phone and shipped       | **Not done.** The bot is written and waits for its token. There are no run logs or chat screenshots |
| Dollars per feature                                | **No number** until a live run                                                                      |

## Load

| Users an hour | p95 before | p95 after | Failed before | Failed after |
| ------------: | ---------: | --------: | ------------: | -----------: |
|        10,000 |      24 ms |     16 ms |            0% |           0% |
|        25,000 |   1,816 ms |    542 ms |            0% |           0% |
|       100,000 |  10,667 ms |  4,933 ms |         26.6% |           0% |

Measured on one laptop, not in production. [All seven tiers](../docs/load-testing/REPORT.md)
