# Bolisu

Shared expenses for flatmates and trips in Kazakhstan. Members add what they paid, Bolisu keeps one running ledger and shows the fewest transfers that settle it.

Status: in development. Live links will be added here after the first deployment.

## Quickstart

Requires Node.js 24 or newer.

```sh
npm ci
npm run check
```

## Layout

| Path              | Contents                                              |
| ----------------- | ----------------------------------------------------- |
| `packages/ledger` | Double-entry ledger, split rules, debt simplification |
| `apps`            | API and web app                                       |
| `docs`            | Product, specs, agents, load testing, infrastructure  |
| `infra`           | Terraform and Helm                                    |
