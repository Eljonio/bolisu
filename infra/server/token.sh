#!/bin/sh
# Kubernetes credential plugin for GitHub Actions. The token is never written to disk.
set -eu
curl -fsS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=bolisu" |
  jq --arg until "$(date -u -d '+3 minutes' +%Y-%m-%dT%H:%M:%SZ)" '{
    apiVersion: "client.authentication.k8s.io/v1", kind: "ExecCredential",
    status: { token: .value, expirationTimestamp: $until } }'
