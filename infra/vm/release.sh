#!/bin/bash
# Builds the images of one commit on the server and rolls them out. Usage, on the server: release.sh <commit>
# The server builds what GitHub has: nothing is copied from a laptop.
set -euo pipefail
sha=${1:?commit}
src=${SRC:-$HOME/bolisu-src}
[ -d "$src/.git" ] || git clone -q https://github.com/royce-creator/bolisu.git "$src"
git -C "$src" fetch -q origin && git -C "$src" checkout -q --detach "$sha"
for name in api web; do
  docker build -q -f "$src/infra/docker/$name.Dockerfile" -t "bolisu-$name:$sha" "$src" >/dev/null
  docker save "bolisu-$name:$sha" | sudo k3s ctr images import - >/dev/null
done
sudo KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm upgrade --install bolisu "$src/infra/helm/bolisu" -n prod --create-namespace \
  -f "$src/infra/helm/bolisu/values-prod.yaml" -f "$src/infra/vm/values-vm.yaml" \
  --set image.tag="$sha" --atomic --timeout 6m
# The same gate as CI: a release that fails the smoke test goes back to the previous one.
"$src/infra/docker/smoke.sh" https://bolisu.kz || {
  sudo KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm rollback bolisu -n prod --wait
  exit 1
}
