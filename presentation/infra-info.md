# Infrastructure

```mermaid
flowchart TB
  U[Phone] -->|HTTPS| C[Cloudflare: DNS, TLS, filtering]
  C -->|tunnel, no open ports| T
  subgraph S[One server, k3s]
    T[Traefik: routes, limits, headers] --> W[Web]
    T --> A[API, 2 to 6 pods]
    A --> P[PgBouncer] --> D[(PostgreSQL)]
    A -.-> O[OpenTelemetry] -.-> G[Grafana, Loki, Tempo, Prometheus]
  end
  D -->|nightly backup and log| B[(S3 bucket)]
  G -->|alert| M[Telegram]
  H[GitHub Actions] -->|signed identity, no stored keys| S
```

## State

| Part                              | Local cluster                                              | Internet                                       |
| --------------------------------- | ---------------------------------------------------------- | ---------------------------------------------- |
| Application, autoscaling, pooling | Works                                                      | [Temporary address](https://bolisu.gf-ops.com) |
| Metrics, traces, logs, alerts     | Works, outage detected in 46 s                             | Pending                                        |
| Images, scanned by Trivy          | Published to GHCR and run from there                       |                                                |
| Backup and restore                | 30 s, all postings identical                               | Needs the outside bucket                       |
| `bolisu.kz`                       | Bought at PS.kz on 2026-12-17, name servers set            | **Waits for the registry**                     |
| TLS grade                         |                                                            | **Needs the domain to resolve**                |
| Cloudflare as code                | Zone, TLS settings, DNS and tunnel applied, tunnel healthy | [edge.tf](../infra/terraform/edge.tf)          |
| Server                            | Production runs on a laptop cluster for now                | **Pending**                                    |

## Drills

| Drill                                                        | Result                                |
| ------------------------------------------------------------ | ------------------------------------- |
| [Restore](../docs/infra/backup-restore-drill.md)             | Passed                                |
| [Database killed, API pod killed](../docs/infra/game-day.md) | Recovered alone. Found one bug, fixed |
| [Monitoring out of memory](../docs/infra/postmortem-01.md)   | Unplanned. Two actions done, one open |

[Runbooks](../docs/infra/RUNBOOKS.md), [cost](../docs/infra/finops.md), [why one server](../docs/adr/0002-own-server.md)
