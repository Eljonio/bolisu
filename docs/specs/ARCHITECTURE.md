# Architecture

```mermaid
flowchart LR
  P[Phone browser] --> E[Cloudflare: HTTPS, filtering]
  T[Telegram] --> E
  E --> I[Traefik: routes, limits, headers]
  I --> W[Web: static files]
  I --> A[API: Fastify]
  A --> B[PgBouncer] --> D[(PostgreSQL)]
  A --> V[(Valkey: limits, bot queue)]
  A --> G[Gemini]
  A --> T
  A -. traces, metrics, logs .-> O[OpenTelemetry Collector] --> L[Grafana, Loki, Tempo, Prometheus]
```

## Parts

| Part                | Does                                                        | Must not                                       |
| ------------------- | ----------------------------------------------------------- | ---------------------------------------------- |
| `packages/ledger`   | Splits, postings, balances, debt simplification             | Touch network, clock or database               |
| `packages/contract` | Types generated from `openapi.yaml`                         | Be edited by hand                              |
| `apps/api`          | Checks access, stores entries, talks to Gemini and Telegram | Calculate a balance outside the ledger package |
| `apps/web`          | Shows state and sends commands                              | Calculate shares or balances                   |

## A new expense, step by step

1. The page sends the expense with an idempotency key that stays the same for every retry.
2. Fastify checks the request against `openapi.yaml`. Unknown fields are refused.
3. In one transaction the API checks membership, claims the key, asks the ledger package for postings and stores them.
4. At commit the database adds up the postings and refuses the entry if the sum is not zero.
5. The next view reads the postings and the ledger package returns balances and transfers.

## When something fails

| Failure                       | What the user sees                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Connection drops after saving | The page retries with the same key and gets the same entry                                                  |
| Gemini is slow or down        | "Введите расход вручную" after a bounded wait. After repeated failures the API stops calling it for a while |
| Telegram repeats an update    | Nothing, the update id is already recorded                                                                  |
| An API pod dies               | Nothing, another pod answers                                                                                |
| Valkey is down                | Nothing on the site: limits stay only at Traefik. Bot messages wait until Telegram repeats them             |
| The database is gone          | Readiness fails, traffic stops, an alert fires                                                              |

Decisions with their price: [docs/adr](../adr). How it is deployed: [infra](../../infra/README.md).
