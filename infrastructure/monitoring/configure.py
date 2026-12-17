"""Reconcile Planoriva uptime and alert policies using the operator's gcloud identity."""
import argparse
import json
import subprocess
from urllib.request import Request, urlopen
from urllib.error import HTTPError


def api(path, body=None, method=None):
    request = Request(
        "https://monitoring.googleapis.com/v3/" + path,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        data=json.dumps(body).encode() if body else None, method=method,
    )
    try:
        with urlopen(request, timeout=30) as response:
            return json.load(response)
    except HTTPError as exc:
        raise SystemExit(exc.read().decode()) from exc


def threshold(title, metric, limit, align, reduce, duration="0s", period="300s"):
    return {
        "displayName": title,
        "conditionThreshold": {
            "filter": metric, "comparison": "COMPARISON_GT", "thresholdValue": limit,
            "duration": duration,
            "aggregations": [{"alignmentPeriod": period, "perSeriesAligner": align,
                              "crossSeriesReducer": reduce}],
        },
    }


def configure():
    checks = api(root + "/uptimeCheckConfigs").get("uptimeCheckConfigs", [])
    check = next((c for c in checks if c["displayName"] == "Planoriva HTTPS readiness"), None)
    if not check:
        check = api(root + "/uptimeCheckConfigs", {
            "displayName": "Planoriva HTTPS readiness",
            "monitoredResource": {"type": "uptime_url", "labels": {
                "project_id": args.project, "host": args.host,
            }},
            "httpCheck": {"path": "/health", "port": 443, "useSsl": True, "validateSsl": True},
            "contentMatchers": [{"content": '"status":"ok"'}],
            "period": "300s", "timeout": "10s",
        })
    if check["monitoredResource"]["labels"]["host"] != args.host:
        raise SystemExit("Existing check refers to a different host")
    check_id = check["name"].split("/")[-1]
    print("Uptime check", check_id)

    lb = f'resource.type="https_lb_rule" AND resource.label.url_map_name="{args.url_map}"'
    conditions = [
        threshold("HTTPS failure from at least two locations",
                  'resource.type="uptime_url" AND metric.type="monitoring.googleapis.com/uptime_check/check_passed" '
                  f'AND metric.label.check_id="{check_id}"',
                  1, "ALIGN_NEXT_OLDER", "REDUCE_COUNT_FALSE", "60s"),
        threshold("At least five 5xx responses in five minutes",
                  lb + ' AND metric.type="loadbalancing.googleapis.com/https/request_count" '
                  'AND metric.label.response_code_class="500"', 4, "ALIGN_SUM", "REDUCE_SUM"),
        threshold("PostgreSQL volume above 80% for five minutes",
                  'resource.type="k8s_pod" AND metric.type="kubernetes.io/pod/volume/utilization" '
                  'AND resource.label.namespace_name="task-calendar" '
                  'AND resource.label.cluster_name="task-calendar-gke" '
                  'AND metric.label.persistentvolumeclaim_name="postgres-data-postgres-0"',
                  0.8, "ALIGN_MAX", "REDUCE_MAX", "300s"),
        threshold("HTTPS p95 above 3 seconds for five minutes",
                  lb + ' AND metric.type="loadbalancing.googleapis.com/https/total_latencies"',
                  3000, "ALIGN_PERCENTILE_95", "REDUCE_MAX", "300s"),
    ]
    name = "Planoriva production availability, errors and latency"
    policy = {
        "displayName": name, "conditions": conditions, "combiner": "OR", "enabled": True,
        "notificationChannels": [args.channel],
        "documentation": {"mimeType": "text/markdown", "content":
            "Check public /health, Ingress, backend readiness, database and recent rollouts in task-calendar."},
    }
    existing = api(root + "/alertPolicies").get("alertPolicies", [])
    current = next((p for p in existing if p["displayName"] == name), None)
    if current:
        result = api(current["name"] + "?updateMask=conditions,notificationChannels,documentation,enabled",
                     policy, "PATCH")
    else:
        result = api(root + "/alertPolicies", policy)
    print("Policy", result["name"], "enabled", result["enabled"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for option in ("project", "host", "url-map", "channel"):
        parser.add_argument("--" + option, required=True)
    args = parser.parse_args()
    root = "projects/" + args.project
    token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    configure()
