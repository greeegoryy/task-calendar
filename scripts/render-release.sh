#!/usr/bin/env bash
set -euo pipefail

# Render locally so CI can check exactly the same templates as CD without credentials.
repository=${1:?expected owner/repository}
sha=${2:?expected commit SHA}
out=${3:?expected output directory}
images="ghcr.io/${repository,,}"
manifests="$(dirname "${BASH_SOURCE[0]}")/../infrastructure/kubernetes"
mkdir -p "$out"

for app in backend frontend; do
  kubectl set image --local -f "$manifests/$app.yaml" \
    "$app=$images-$app:$sha" -o yaml > "$out/$app.yaml"
done

kubectl set image --local -f "$manifests/alembic-migration-job.yaml" \
  "alembic=$images-backend:$sha" -o yaml > "$out/migration.yaml"
