# Planoriva

Planoriva is a task calendar and an AI-assisted DevOps learning project. Try [the demo](https://dailyflow-app.duckdns.org/demo) without registering. Plan recurring tasks, review **My day** and sign in to receive email reminders. The interface and emails use Polish in Poland and English elsewhere. The theme follows the device when you first visit.

[Open Planoriva](https://dailyflow-app.duckdns.org/) · [Architecture](docs/devops.md) · [User manual](docs/user-manual.md) · [GitHub Actions](https://github.com/greeegoryy/task-calendar/actions)

## Run locally

Install Git, Docker and the Compose plugin. On Windows, enable Docker Desktop integration for your WSL distribution.

```bash
git clone https://github.com/greeegoryy/task-calendar.git
cd task-calendar
docker compose up --build --wait --wait-timeout 150
```

1. Register at [localhost:3000](http://localhost:3000) with a test address such as `demo@example.com`.
2. Open the activation email in [Mailpit](http://localhost:8025) and follow its link.
3. Set a password of 12–128 characters, sign in and create a task.

Compose runs PostgreSQL, Alembic, FastAPI, Nginx and Mailpit. The migration container should exit with code 0. Local language selection uses your device locale. [Troubleshooting and administrator setup](docs/user-manual.md)

## Exercise the delivery pipeline

| Check | How to run it | What it proves |
| --- | --- | --- |
| Smoke test | `bash scripts/smoke-test.sh http://localhost:3000` | Nginx serves the application shell and the API can query PostgreSQL. |
| Staging | `python3 scripts/staging-test.py` | Tests activation, recurring tasks, email delivery, password recovery and account removal using Compose and Mailpit. |
| Database recovery | `bash scripts/postgres-recovery-drill.sh` | Two isolated Compose projects verify a synthetic snapshot, its Alembic revision, and application startup after restore. |
| Frontend rollback | Run [the manual workflow](.github/workflows/rollback-drill.yml) in Actions | A temporary kind cluster serves a faulty release, detects HTTP 503 and restores the working version. |

CI tests migrations against PostgreSQL 17 and exercises an isolated Compose staging stack and scans the release images before publishing them. CD uses Workload Identity Federation to deploy the tested images by digest to GKE. [Deployment prerequisites and monitoring](docs/devops.md)

Use `docker compose logs --tail=100` for diagnostics and `docker compose down` to stop the stack while keeping the database.
