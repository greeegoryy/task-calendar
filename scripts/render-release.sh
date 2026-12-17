#!/usr/bin/env bash
set -euo pipefail

# CI can validate templates offline by tag. CD supplies the digests from the same run.
repository=${1:?expected owner/repository}
sha=${2:?expected commit SHA}
out=${3:?expected output directory}
digests=${4:-}
manifests="$(dirname "${BASH_SOURCE[0]}")/../infrastructure/kubernetes"
mkdir -p "$out"

for app in backend frontend; do
  image="ghcr.io/${repository,,}-$app"
  if [[ -n "$digests" ]]; then
    digest=$(<"$digests/$app")
    [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Invalid $app digest" >&2; exit 1; }
    image="$image@$digest"
  else
    image="$image:$sha"
  fi
  kubectl set image --local -f "$manifests/$app.yaml" \
    "$app=$image" -o yaml > "$out/$app.yaml"
  if [[ "$app" == backend ]]; then
    kubectl set image --local -f "$manifests/alembic-migration-job.yaml" \
      "alembic=$image" -o yaml > "$out/migration.yaml"
  fi
done
