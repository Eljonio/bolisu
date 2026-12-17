# Infrastructure

| Path          | Contents                                                                    |
| ------------- | --------------------------------------------------------------------------- |
| `docker/`     | Images, web server config, smoke test                                       |
| `helm/bolisu` | The application for dev and prod                                            |
| `helm/issuer` | Let's Encrypt certificate issuer                                            |
| `terraform/`  | Google Cloud: network, cluster, registry, DNS, backups, secrets, keyless CI |

## First deployment

```sh
gcloud auth application-default login
cd infra/terraform
./bootstrap.sh <project-id> europe-west3
tofu init -backend-config=bucket=<project-id>-tfstate
tofu apply -var project_id=<project-id> -var domain=<domain> -var acme_email=<email>
```

Then enter `name_servers` at the domain registrar and save every value of `github_variables` as a repository variable. From that point each merge to `main` deploys to dev, and prod waits for a reviewer.

Status: validated, not applied yet. The cloud account and the domain are pending.

## Accepted risk

The cluster's API endpoint is reachable from the internet (Trivy GCP-0061), because GitHub runners have no fixed addresses. Access still needs a Google identity with a role on the cluster.
