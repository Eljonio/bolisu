#!/bin/sh
# Writes a kubeconfig that asks GitHub for a fresh token on every expiry. Usage: login.sh <cluster address>
set -eu
here=$(cd "$(dirname "$0")" && pwd)
kubectl config set-cluster bolisu --server="$1"
kubectl config set-credentials github --exec-api-version=client.authentication.k8s.io/v1 \
  --exec-interactive-mode=Never --exec-command="$here/token.sh"
kubectl config set-context bolisu --cluster=bolisu --user=github
kubectl config use-context bolisu
