# Infrastructure

| Path                 | Contents                                                              |
| -------------------- | --------------------------------------------------------------------- |
| `docker/`            | Images, web server config, smoke test                                 |
| `helm/bolisu`        | The application for dev and prod                                      |
| `helm/observability` | OpenTelemetry Collector, Grafana, Loki, Tempo, Prometheus, alerts     |
| `server/`            | Turns a clean Ubuntu server into the cluster, keyless sign-in for CI  |
| `terraform/`         | Cloudflare zone, tunnel and DNS, database operator, namespaces, roles |
| `local.sh`           | Builds and releases to a local k3d cluster                            |

## First deployment

1. On the server: `sudo ./install.sh Eljonio/bolisu`
2. From a machine with the kubeconfig:

```sh
export KUBE_CONFIG_PATH=<kubeconfig> CLOUDFLARE_API_TOKEN=<token>
export TF_VAR_domain=<domain> TF_VAR_cloudflare_account_id=<id>
cd infra/terraform && tofu init && tofu apply
```

3. Enter `name_servers` at the domain registrar.
4. Keys, from a file that is not in the repository: `kubectl -n dev create secret generic bolisu-keys --from-env-file=<file>`, then the same for `prod`.
5. Save `https://cluster.<domain>` as the repository variable `CLUSTER_URL`. From that point each merge to `main` deploys to dev, and prod waits for a reviewer.

Status: the charts run on a local cluster. The server, the domain and step 2 are pending.

## Accepted risk

The cluster's API is reachable through the tunnel, because GitHub runners have no fixed addresses. It refuses anonymous requests and accepts only tokens GitHub issued for the `main` branch of this repository. Each token is limited to one namespace.
