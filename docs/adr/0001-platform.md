# 0001. Platform choices

Status: accepted, 2026-12-17

| Decision                         | Reason                                                                | Cost of it                                                           |
| -------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| GKE with Artifact Registry       | Listed as an approved equivalent; a new account gets trial credit     | Trial quotas cannot be raised, so the top load tiers may not fit     |
| Traefik as ingress               | Ships with k3s, so local and cloud run the same middlewares           | Middlewares are Traefik-specific resources                           |
| CloudNativePG with PgBouncer     | Same manifests locally and in the cloud, pooling and backups included | We operate the database ourselves                                    |
| Plain Node.js running TypeScript | No build step for the API, small image                                | Only erasable TypeScript syntax is allowed                           |
| Guest sign-in by name            | An invited person joins in one step                                   | A lost cookie means a lost account until Google sign-in is connected |
