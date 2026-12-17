# Bolisu

Shared expenses for flatmates and trips in Kazakhstan. Members add what they paid, Bolisu keeps one running ledger and shows the fewest transfers that settle it.

```mermaid
flowchart LR
  P[Phone or Telegram] --> E[Cloudflare: HTTPS] --> T[Traefik]
  T --> W[React page]
  T --> A[API] --> B[PgBouncer] --> D[(PostgreSQL)]
  A --> G[Gemini: receipt photos]
  A -.-> O[OpenTelemetry, Grafana]
```

## Status, 2026-12-17

| Area           | Works                                                                                                                                          | Missing                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Product        | Groups, invites, expenses, undo, settlement, history, interview form                                                                           | **Interviews, users**                                 |
| Integrations   | Gemini, Telegram and Google sign-in against local fakes                                                                                        | Live keys                                             |
| Agents         | Orchestrator tested with a fake agent. On-call responder [tried on a real outage](docs/agents/oncall-drill.md). Phone bot written, not started | A live run, so no logs and no cost per feature        |
| Load           | Seven tiers, 1,000 to 100,000 users an hour, on a laptop                                                                                       | A run against the server                              |
| Infrastructure | `bolisu.kz` bought at PS.kz, zone and tunnel created by OpenTofu. Helm charts, alerts, backups and drills on a local cluster                   | Delegation in the `.kz` registry, a server, TLS grade |

**Live: [bolisu.gf-ops.com](https://bolisu.gf-ops.com)**, interview form: [/interview](https://bolisu.gf-ops.com/interview). This is a temporary address. `bolisu.kz` was bought on 2026-12-17 and points to Cloudflare, but the `.kz` registry has not published it yet. Until there is a server, production runs on a laptop behind the tunnel, so the site answers only while that laptop is on.

## Quickstart

Requires Node.js 24 and Docker.

```sh
npm ci
docker compose up --build                           # the whole application on port 8088

docker compose -f compose.test.yaml up -d --wait    # PostgreSQL and Valkey for the tests
npm run check                                       # lint, types, tests
```

## How it works

Entries never change, balances are always computed from them, and the API contract comes before the code. Diagrams: [architecture](docs/specs/ARCHITECTURE.md), [data model](docs/specs/DATA_MODEL.md). Scope and proof for each requirement: [PRD](docs/specs/PRD.md).

## Where to look

| Question                     | Document                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is there demand?             | [Pain mining](docs/product/pain-mining.md), [office hours](docs/product/office-hours.md), [unit economics](docs/product/unit-economics.md)                             |
| How do agents work here?     | [Orchestrator](docs/agents/ORCHESTRATOR.md), [skills](docs/agents/SKILLS_INVENTORY.md), [AGENTS.md](AGENTS.md)                                                         |
| How is the AI part checked?  | [Receipt evals](evals/README.md)                                                                                                                                       |
| What does it carry?          | [Load test report](docs/load-testing/REPORT.md)                                                                                                                        |
| What happens when it breaks? | [Runbooks](docs/infra/RUNBOOKS.md), [game day](docs/infra/game-day.md), [postmortem](docs/infra/postmortem-01.md), [restore drill](docs/infra/backup-restore-drill.md) |
| What does it cost?           | [FinOps](docs/infra/finops.md)                                                                                                                                         |
| Slides                       | [Final presentation](presentation/final_presentation.pdf)                                                                                                              |

## Layout

| Path              | Contents                                                             |
| ----------------- | -------------------------------------------------------------------- |
| `packages/ledger` | Double-entry ledger, split rules, debt simplification                |
| `apps`            | API and web app                                                      |
| `.claude/skills`  | Our own agent skills: ledger review, contract drift, incident triage |
| `docs`            | Product, specs, agents, load testing, infrastructure                 |
| `infra`           | Terraform and Helm                                                   |
