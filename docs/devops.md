# Planoriva DevOps Architecture

Planoriva demonstrates how a containerized application moves from a Git change to a deployed service backed by PostgreSQL. This document describes the local environment, the CI/CD pipeline, the infrastructure on Google Kubernetes Engine (GKE), and the resources managed with Terraform.

## Environments and build artifacts

| Environment | What runs | Where data lives |
| --- | --- | --- |
| Local | Docker Compose with PostgreSQL 17, a one-off Alembic migration container, FastAPI, Nginx, and Mailpit. Host ports 3000, 8000, and 8025 bind to loopback. | The `postgres_data` volume stores the database. The `alembic_version` table tracks the schema revision. |
| CI | GitHub-hosted runners use Node.js 22, Python 3.12, and a temporary PostgreSQL service. Builds and tests run before the staging job. | The separate `calendar_test` database exists for the duration of the job. |
| Ephemeral staging | A dedicated Compose project on a disposable GitHub runner runs the candidate images, PostgreSQL and Mailpit. | Synthetic accounts and mail exist only on the runner. |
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

The application deployer does not manage these resources. Without a region header, the API uses the first device locale, so `en-PL` selects Polish and `pl-GB` selects English. Bare `pl` selects Polish. The default is English. The app reads `GET /api/language` at startup. Account emails follow the same rule. A reminder uses the language selected when it was scheduled. Test both outcomes locally through Nginx with simulated headers.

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
| `google_logging_metric.backup_success` | Counts successful uploads after checksum and restore verification. |
| `google_monitoring_alert_policy.stale_backup` | Detects when no successful backup signal has appeared in the past 20 hours. It can send notifications through an existing Cloud Monitoring channel. |

The [Kubernetes CronJob](../infrastructure/backup/cronjob.yaml) runs separately and sends PostgreSQL dumps to the bucket every 12 hours. Kubernetes manifests manage the workload and its ServiceAccount. The current Terraform configuration covers the cloud resources shown above. The GKE cluster, node pools, Kubernetes workloads, and email notification channel are provisioned separately. The local Docker setup runs independently of Terraform.

## From commit to deployment

1. [CI](../.github/workflows/ci.yml) builds React and runs `alembic upgrade head`, `alembic check` and pytest against a disposable PostgreSQL database. Test dependencies live in `backend/requirements-test.txt`. Both database URLs must point to the same `calendar_test` database.
2. CI checks the Compose configuration, renders Kubernetes manifests offline and starts the stack. The [smoke test](../scripts/smoke-test.sh) requires a React root at `/` and `{"status":"ok"}` at `/health`. The [staging scenario](../scripts/staging-test.py) checks activation, login, recurring tasks, a real SMTP reminder in Mailpit, recovery and deletion. The job restores its staging dump using the backup image. [Trivy](../scripts/scan-images.sh) blocks publishing on fixable high or critical findings in the three release images. Only a push to main publishes images to GHCR. Application images get SHA and `latest` tags, the backup image gets a SHA tag.
3. [CD](../.github/workflows/cd.yml) serializes deployments and rejects stale commits. CD downloads only the digest artifact from the triggering CI run and validates each digest. The [render script](../scripts/render-release.sh) sets the same backend image for the migration Job and API. The Deployment templates contain placeholders. Use the rendered files for release inspection.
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

## Account and reminder operations

PostgreSQL counters limit attempts per normalized email and operation across API replicas. Each 15-minute window allows five registrations, ten login attempts and three recovery requests. The counters store a hash and expire on subsequent requests. Recovery issues a fresh activation link for pending accounts. Active accounts get a single-use reset token. Changing a password revokes open sessions.

Compose and GKE enable the reminder worker with `ENABLE_REMINDERS=true`. Each replica polls PostgreSQL every 30 seconds. Row locks with `SKIP LOCKED` let replicas share work. Delivery failures retry after two minutes until the start time. SMTP acceptance followed by a database failure can still cause a duplicate. Scheduled times are stored in UTC. Completed tasks are skipped. Check backend logs for delivery errors and verify SMTP credentials if messages stop arriving.

## Monitoring and backup verification

The [monitoring script](../infrastructure/monitoring/configure.py) uses the current gcloud identity. Supply the existing HTTPS URL map and the full resource name of a verified notification channel. The policy covers failed HTTPS checks from two locations, five 5xx responses in five minutes, a p95 above three seconds for five minutes and PostgreSQL volume usage above 80% for five minutes.

```bash
python3 infrastructure/monitoring/configure.py --project task-calendar-515012 \
  --host dailyflow-app.duckdns.org --url-map "$URL_MAP" --channel "$CHANNEL"
```

The backup CronJob runs at midnight and noon UTC. The [backup script](../infrastructure/backup/image/backup.sh) checks size and MD5 against the uploaded GCS object's metadata. It then [restores the same archive](../infrastructure/backup/image/restore-check.sh) in a temporary PostgreSQL cluster on a private Unix socket inside the backup pod. It checks the migration table and account references, then removes the cluster. Only a successful restore emits the backup success event. This preserves the workload's create-only bucket access. Size the temporary volume for the dump, the restored database and its WAL as data grows.

After testing a new backup image, an operator updates the CronJob separately using the `postgres-backup` digest from the successful CI run's `release-digests` artifact. The application deployer cannot patch CronJobs.

```bash
kubectl -n task-calendar set image cronjob/dailyflow-postgres-backup \
  "backup=ghcr.io/greeegoryy/task-calendar-postgres-backup@$BACKUP_DIGEST"
```

## Remaining operational risks

A single node and a single PostgreSQL instance still limit availability. Rehearse recovery from a retained object with an authorized reader to measure end-to-end recovery time, including download and cutover. Periodically verify notification delivery with the on-call recipient.
