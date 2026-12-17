#!/usr/bin/env bash
set -euo pipefail

# Pin the scanner and verify the release archive before running it.
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
curl -fsSL --retry 3 --max-time 180 \
  https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz \
  -o "$dir/trivy.tar.gz"
echo "c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6  $dir/trivy.tar.gz" | sha256sum -c -
tar -xzf "$dir/trivy.tar.gz" -C "$dir" trivy

status=0
for image in "$@"; do
  "$dir/trivy" image --image-src docker --scanners vuln --no-progress --ignore-unfixed \
    --severity CRITICAL,HIGH --format json --output "$dir/report.json" "$image"
  jq -r '.Results[] | .Target as $target | .Vulnerabilities[]? |
    [$target, .Severity, .VulnerabilityID, .PkgName, .InstalledVersion, .FixedVersion] | @tsv' "$dir/report.json"
  if jq -e 'any(.Results[].Vulnerabilities[]?; .Severity == "CRITICAL" or .Severity == "HIGH")' "$dir/report.json" >/dev/null; then
    echo "Fixable high or critical vulnerability in $image" >&2
    status=1
  fi
done
exit "$status"
