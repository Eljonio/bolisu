# Bolisu

Shared expenses for flatmates and trips in Kazakhstan. Members add what they paid, Bolisu keeps one running ledger and shows the fewest transfers that settle it.

```mermaid
flowchart LR
  P[Phone or Telegram] --> E[Cloudflare: HTTPS] --> T[Traefik]
  T --> W[React page]
  T --> A[API] --> B[PgBouncer] --> D[(PostgreSQL)]
  A --> G[Gemini: receipt photos, chat assistant]
  A -.-> O[OpenTelemetry, Grafana]
```

## Status, 2026-12-18

| Area           | Works                                                                                                                                                                                                                                                                                                       | Missing                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Product        | Groups (create, rename, delete), invites, expenses (add, edit, undo; split equally or by the lines of a bill), settlement, history, a chat assistant that drafts an expense from a message or a receipt photo; installs to the home screen (PWA), and a one-time code carries the account to another device | **Interviews, users**                                               |
| Integrations   | Gemini live: [12 of 12 receipts read right](evals/results/2026-12-18.md). Telegram bot on a live key. Google sign-in against a local fake                                                                                                                                                                   | Google keys                                                         |
| Agents         | Orchestrator tested with a fake agent. On-call responder [tried on a real outage](docs/agents/oncall-drill.md). Phone bot written, not started                                                                                                                                                              | A live run, so no logs and no cost per feature                      |
| Load           | Seven tiers, 1,000 to 100,000 users an hour, on a laptop                                                                                                                                                                                                                                                    | A run against the server                                            |
| Infrastructure | `bolisu.kz` on Cloudflare, zone and tunnel created by OpenTofu. Production on a k3s virtual machine on a server in Talgar, released by [`infra/vm/release.sh`](infra/vm/release.sh)                                                                                                                         | Telemetry and alerts on that machine, the VM in OpenTofu, TLS grade |

**Live: [bolisu.kz](https://bolisu.kz)**, interview form: [/interview](https://bolisu.kz/interview). Until 2026-12-18 the `.kz` registry had not published the domain, so the first address was `bolisu.gf-ops.com`, which still works.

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
