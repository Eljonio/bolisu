#!/bin/sh
# Turns a clean Ubuntu server into a one-node k3s cluster that trusts this repository's GitHub Actions.
# Usage, as root: install.sh [owner/repo]
set -eu
repo=${1:-Eljonio/bolisu}
version=v1.37.4+k3s1

mkdir -p /etc/rancher/k3s /var/lib/rancher/k3s/server/manifests
cat >/etc/rancher/k3s/github.yaml <<EOF
apiVersion: apiserver.config.k8s.io/v1
kind: AuthenticationConfiguration
jwt:
  - issuer:
      url: https://token.actions.githubusercontent.com
      audiences: [bolisu]
    claimValidationRules:
      - { claim: repository, requiredValue: $repo }
      - { claim: ref, requiredValue: refs/heads/main }
    claimMappings:
      username: { claim: sub, prefix: "github:" }
EOF
cat >/etc/rancher/k3s/config.yaml <<EOF
secrets-encryption: true
write-kubeconfig-mode: "600"
kube-apiserver-arg: [authentication-config=/etc/rancher/k3s/github.yaml]
EOF
# cloudflared runs inside the cluster, so the visitor's address arrives in a header from the pod network.
cat >/var/lib/rancher/k3s/server/manifests/traefik-config.yaml <<EOF
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata: { name: traefik, namespace: kube-system }
spec:
  valuesContent: |-
    service: { type: ClusterIP }
    ports:
      web: { forwardedHeaders: { trustedIPs: [10.42.0.0/16] } }
EOF

ufw allow OpenSSH
ufw allow from 10.42.0.0/16
ufw allow from 10.43.0.0/16
ufw --force enable
curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION=$version sh -
k3s kubectl wait --for=condition=Ready node --all --timeout=180s
