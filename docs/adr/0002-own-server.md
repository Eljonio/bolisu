# 0002. One server with k3s instead of Google Cloud

Status: accepted, 2026-12-17. Replaces the GKE row of 0001.

## Why

There is no budget for a managed cluster, and an own server in Kazakhstan costs nothing extra. The assignment lists k3s on a rented server as an approved equivalent.

| Was                         | Now                                                                       |
| --------------------------- | ------------------------------------------------------------------------- |
| GKE                         | One k3s node, set up by `infra/server/install.sh`                         |
| Artifact Registry           | GitHub Container Registry, pushed with the workflow's own token           |
| Workload identity           | The cluster accepts GitHub's OIDC tokens directly, one role per namespace |
| Load balancer, cert-manager | Cloudflare Tunnel: HTTPS at the edge, no open ports on the server         |
| Secret Manager              | Kubernetes secrets, encrypted at rest by k3s                              |
| Cloud Storage for backups   | Any S3-compatible storage                                                 |

## What we give up

- One machine is one point of failure. Two database instances protect from a crashed pod, not from a dead server.
- The server shares hardware with other systems, so load tests above what it can take do not run there.
- Adding nodes is manual. Pod autoscaling works, node autoscaling does not.
