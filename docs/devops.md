# Planoriva DevOps Architecture

Planoriva demonstrates how a containerized application moves from a Git change to a deployed service backed by PostgreSQL. This document describes the local environment, the CI/CD pipeline, the infrastructure on Google Kubernetes Engine (GKE), and the resources managed with Terraform.

## Environments and build artifacts

| Environment | What runs | Where data lives |
| --- | --- | --- |
| Local | Docker Compose with PostgreSQL 17, a one-off Alembic migration container, FastAPI, Nginx, and Mailpit. Host ports 3000, 8000, and 8025 bind to loopback. | The `postgres_data` volume stores the database. The `alembic_version` table tracks the schema revision. |
| CI | GitHub-hosted runners use Node.js 22, Python 3.12, and a temporary PostgreSQL service. Compose runs a smoke test after the frontend build and backend tests pass. | The separate `calendar_test` database exists for the duration of the job. |
| Rollback drill | A manually triggered workflow creates a kind cluster, builds two variants of the frontend, and runs a stub health service. | The workflow uses a temporary cluster with test data. |
| Production | GKE in `europe-west3-a`, the `task-calendar` namespace, images from GHCR, and a public HTTPS ingress. | PostgreSQL uses a StatefulSet with a 5 GiB `standard-rwo` persistent volume with `ReadWriteOnce` access. |

The frontend image uses a multi-stage build. Node.js 22 produces static assets, and Nginx serves them. The backend image contains Python 3.12, Uvicorn, and Alembic, so the API and its migration job can use the same release image. [Compose](../compose.yaml) · [Frontend Dockerfile](../frontend/Dockerfile) · [Backend Dockerfile](../backend/Dockerfile)

## GKE traffic flow

```mermaid
flowchart LR
    Browser["Browser"] -->|HTTPS| Ingress["GKE Ingress"]
    Ingress --> Web["Nginx and React"]
    Web -->|/api/| API["FastAPI"]
    API --> DB[("PostgreSQL StatefulSet and PVC")]
    API --> SMTP["SMTP"]
    Migration["Alembic Job"] --> DB
```

Ingress routes traffic to the frontend using a managed TLS certificate. Nginx serves React and proxies API requests to FastAPI. PostgreSQL runs as a single-replica StatefulSet with persistent storage. Both Deployments use two replicas, one surge pod and zero unavailable pods. A single node remains a shared point of failure. [Ingress](../infrastructure/kubernetes/ingress.yaml) · [Nginx configuration](../frontend/nginx.conf) · [Backend](../infrastructure/kubernetes/backend.yaml) · [PostgreSQL](../infrastructure/kubernetes/postgres.yaml)

### Kubernetes resources and deployment prerequisites

- The Ingress routes to `frontend-https`, a NodePort Service. An operator manages the internal `backend` and `frontend` ClusterIP Services in [app-services.yaml](../infrastructure/kubernetes/app-services.yaml). PostgreSQL uses a headless Service. Existing Services keep their names and ports.
- `FrontendConfig` redirects HTTP to HTTPS. The Ingress references a reserved global IP and a `ManagedCertificate`. DNS must point the application domain to that IP. [FrontendConfig](../infrastructure/kubernetes/frontend-config.yaml) · [Certificate](../infrastructure/kubernetes/managed-certificate.yaml)
- The frontend checks readiness on `/`. Backend readiness uses `/health` and returns HTTP 503 on a database error. Liveness uses `/live` so that a database outage alone does not restart the API. PostgreSQL uses `pg_isready`. The manifests define resource requests and limits.
- `ghcr-secret` authorizes image pulls, `backend-secret` supplies the database URL, `postgres-secret` supplies PostgreSQL's initialization password, and `dailyflow-smtp` supplies SMTP configuration. The repository contains Secret references. Production allows the HTTPS application origin and `capacitor://localhost` for iOS. The API and migration containers run as UID 10001.
- Workload Identity Federation gives GitHub Actions short-lived Google Cloud credentials. Kubernetes Roles and RoleBindings control what the deployer can do in the namespace. The cluster, DNS, deployment identity, pull credentials, and SMTP configuration must be in place before CD runs. [CD workflow](../.github/workflows/cd.yml) · [Kubernetes RBAC](../infrastructure/kubernetes/github-actions-rbac.yaml) · [Workload Identity Federation](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)

### Language selection and GKE setup

The external load balancer derives a country code from the connecting IP. [GKE custom request headers](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/ingress-configuration#user-defined_request_headers) pass [`{client_region}`](https://docs.cloud.google.com/load-balancing/docs/https/custom-headers) as `X-Client-Region`. Only `PL` selects Polish. Other known countries select English. VPNs and proxies can change the detected country. The header controls presentation only.

**One-time operator step** for an existing GKE installation. Check the target cluster and review the diff before applying the BackendConfig and the annotation on the existing NodePort Service. Preserve any other settings already attached to the backend service.

```bash
kubectl config current-context
kubectl -n task-calendar diff -f infrastructure/kubernetes/frontend-https.yaml
kubectl -n task-calendar apply -f infrastructure/kubernetes/frontend-https.yaml
```

The application deployer does not manage these resources. Without a region header, the API uses the first device locale, so `en-PL` selects Polish and `pl-GB` selects English. Bare `pl` selects Polish. The default is English. The app reads `GET /api/language` at startup. Registration applies the same rule to the activation email. Test both outcomes locally through Nginx with simulated headers.

```bash
curl -fsS -H 'X-Client-Region: PL' -H 'Accept-Language: en-US' http://localhost:3000/api/language
curl -fsS -H 'X-Client-Region: DE' -H 'Accept-Language: pl-PL' http://localhost:3000/api/language
```

## Infrastructure as code with Terraform

The Google Cloud configuration in [`infrastructure/backup/gcp`](../infrastructure/backup/gcp) manages four resources:

| Terraform resource | Purpose |
| --- | --- |
| `google_storage_bucket.backups` | Private Cloud Storage bucket with public access prevention, a 30-day object lifecycle rule for PostgreSQL dumps, and seven-day soft delete. |
| `google_storage_bucket_iam_member.backup_writer` | Grants the backup workload object-creation access to that bucket through Workload Identity Federation for GKE. |
| `google_logging_metric.backup_success` | Counts messages that confirm a successful upload to Cloud Storage. |
| `google_monitoring_alert_policy.stale_backup` | Detects when no successful backup signal has appeared in the past 20 hours. It can send notifications through an existing Cloud Monitoring channel. |

The [Kubernetes CronJob](../infrastructure/backup/cronjob.yaml) runs separately and sends PostgreSQL dumps to the bucket every 12 hours. Kubernetes manifests manage the workload and its ServiceAccount. The current Terraform configuration covers the cloud resources shown above. The GKE cluster, node pools, Kubernetes workloads, and email notification channel are provisioned separately. The local Docker setup runs independently of Terraform.

## From commit to deployment

1. [CI](../.github/workflows/ci.yml) builds React and runs `alembic upgrade head`, `alembic check` and pytest against a disposable PostgreSQL database. Test dependencies live in `backend/requirements-test.txt`. Both database URLs must point to the same `calendar_test` database.
2. CI checks the Compose configuration, renders Kubernetes manifests offline and starts the stack. The [smoke test](../scripts/smoke-test.sh) requires a React root at `/` and `{"status":"ok"}` at `/health`. Only a push to main publishes images to GHCR. Application images get SHA and `latest` tags, the backup image gets a SHA tag.
3. [CD](../.github/workflows/cd.yml) serializes deployments and rejects stale commits. The [render script](../scripts/render-release.sh) sets the same backend image for the migration Job and API. The Deployment templates contain placeholders. Use the rendered files for release inspection.
4. CD validates both Deployments with a server-side dry run. Kubernetes generates a unique name for the [migration Job](../infrastructure/kubernetes/alembic-migration-job.yaml). Its deadline is 300 seconds, with no retry. A failed migration stops the release. CD then applies the API and frontend Deployments in order, waits for each rollout and repeats the smoke test over public HTTPS.

Inspect a release locally with Bash, Git and kubectl. These commands do not contact Kubernetes.

```bash
release=$(mktemp -d)
bash scripts/render-release.sh greeegoryy/task-calendar "$(git rev-parse HEAD)" "$release"
grep 'image:' "$release"/*.yaml
```

For a new cluster, provision the namespace, Secrets, Services, PostgreSQL and initial Deployments separately. CD expects both Deployments to exist. An empty database uses `alembic upgrade head`. The [historical stamp Job](../infrastructure/kubernetes/alembic-stamp-job.yaml) only records a revision on an existing matching schema. Keep it out of routine installs.

## Rollback drill in kind

Run [Planoriva rollback drill](../.github/workflows/rollback-drill.yml) manually from the **Actions** tab. It creates a temporary kind cluster on a GitHub runner, builds the actual frontend image, and uses a test backend to serve `/health`.

1. Deploy a working frontend image and verify it with the same smoke-test script used by CD.
2. Deploy a variant whose Nginx configuration returns HTTP 503 for `/health`. The rollout completes, and the smoke test detects the failure.
3. Run `kubectl rollout undo`, confirm which image was restored, and repeat the smoke test. The workflow summary records the time between starting the rollback and passing the test.

The drill exercises frontend rollback. Rolling back the backend after a migration requires a separate PostgreSQL schema-compatibility check. In production, a failed smoke test reports the failure, and the operator decides whether to roll back.

## PostgreSQL recovery drill

Run `bash scripts/postgres-recovery-drill.sh` with Docker Compose. The script creates two temporary projects, backs up synthetic data, writes another task after the backup, and restores into a fresh database. It checks the Alembic revision and verifies that only the earlier task survived before starting the application. It runs the smoke test and reports recovery time, then removes the temporary projects and their volumes.

## Production priorities

1. **Protect accounts.** Limit sign-in and registration attempts, support password recovery and safe activation retries, and define who may read task content. A failed email currently leaves an inactive account that cannot register again.
2. **Measure availability.** Alert on external HTTPS failures, API errors, latency and low database disk space. Verify that an operator receives the alerts. Check node capacity and schema compatibility before testing rolling updates with multiple replicas.
3. **Prove recovery.** Agree on acceptable data loss and downtime. Restore a real GCS backup in an isolated environment with controlled access. Record elapsed time and the newest recovered transaction. The synthetic drill cannot establish production recovery time.
4. **Harden delivery.** Promote images by digest through staging, scan dependencies and images, and pin third-party actions to reviewed commits. Evaluate changes in staging before increasing production resource costs.
