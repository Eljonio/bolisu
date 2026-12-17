# Bolisu

Shared expenses for flatmates and trips in Kazakhstan. Members add what they paid, Bolisu keeps one running ledger and shows the fewest transfers that settle it.

Status: in development. Live links will be added here after the first deployment.

## Quickstart

Requires Node.js 24 or newer.

```sh
npm ci
npm run check
```

## How it works

Entries never change, balances are always computed from them, and the API contract comes before the code. Diagrams: [architecture](docs/specs/ARCHITECTURE.md), [data model](docs/specs/DATA_MODEL.md). Scope and proof for each requirement: [PRD](docs/specs/PRD.md).

## Layout

| Path              | Contents                                              |
| ----------------- | ----------------------------------------------------- |
| `packages/ledger` | Double-entry ledger, split rules, debt simplification |
| `apps`            | API and web app                                       |
| `.claude/skills`  | Our own agent skills: ledger review, contract drift   |
| `docs`            | Product, specs, agents, load testing, infrastructure  |
| `infra`           | Terraform and Helm                                    |
