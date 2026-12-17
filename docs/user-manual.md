# Planoriva Application Manual

Planoriva is a task calendar and an AI-assisted learning project. This manual covers local setup, account activation, the calendar, the administrator panel, and basic troubleshooting. See the [DevOps architecture](devops.md) for deployment and infrastructure details.

## 1. Run the application locally

Follow the [quick start](../README.md#run-locally) to build the stack. Mailpit captures local messages. You can inspect the [OpenAPI documentation](http://localhost:8000/docs) and [database readiness](http://localhost:3000/health). Use `docker compose down` to stop the services. Adding `--volumes` deletes local database data.

## 2. Register and use the calendar

The interface and activation email use Polish for connections from Poland and English elsewhere. The local stack uses the region in your browser locale. [How language selection works](devops.md#language-selection-and-gke-setup)

1. Open the registration form and enter a name and a test email address such as `demo@example.com`.
2. In Mailpit, open **Planoriva – aktywuj konto** or **Planoriva - Activate your account** and follow the activation link. The link is single-use and expires after 24 hours.
3. Set a password between 12 and 128 characters, then sign in with your email address and password.
4. Click or tap a day to highlight it and open the task form with that date. In Week or Day view, click a time slot to set the start time. You can also drag across a range or click **+ Nowe zadanie** (New task). Enter a title, times, and a color, then click **Zapisz** (Save).
5. Click an existing task to edit it, mark it **Wykonane** (Done), or delete it. Drag the task to reschedule it or resize it to change its duration.
6. Switch between **Miesiąc** (Month), **Tydzień** (Week), and **Dzień** (Day). Click **Dzisiaj** (Today) to return to the current date and **Wyloguj** (Sign out) to end your session.

The calendar opens in Month view on phones and desktops. The selected day stays highlighted when you close the form. Click or tap another day to move the highlight. On a phone, tap a `+N` label to see the remaining tasks for a busy day.

To remove your own account, open **Ustawienia konta** (Account settings) next to **Wyloguj** (Sign out). Choose **Usuń konto** (Delete account) and confirm with your current password. This removes your account and its tasks from the active database and signs you out on all devices. Existing backup copies age out under the configured retention policy. The last active administrator must grant administrator access to another active user before deleting their account.

If you reuse an email address, check whether the account already exists. For a new demo, use another address under `example.com`. Mailpit captures the message locally.

## 3. Set up a local administrator

Registration creates a regular user. To set up the first administrator, register and activate a demo account. Run this command only against your local Compose instance. Replace `demo@example.com` with that account's email. Expect exactly one updated row, reported as `UPDATE 1`.

```bash
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U calendar -d calendar \
  -c "UPDATE users SET is_admin = TRUE WHERE email = 'demo@example.com' \
  AND is_active RETURNING email, is_admin;"
```

Sign out and sign back in to refresh the account details. Open **Panel administratora** (Admin panel).

- **Użytkownicy** (Users) lists accounts, their status, and their roles. Use **Usuń konto** (Delete account) in the account's row to delete it and its tasks. The action appears once the account has no administrator role. To remove an administrator account, use **Odbierz admina** (Revoke admin) first. The panel protects the last active administrator.
- **Zadania** (Tasks) lets you filter, edit, and delete tasks across accounts. Create a task in a second account to demonstrate the difference between its owner's calendar and the administrator view.
- **Historia aktywności** (Activity log) shows audit events such as sign-ins, task changes, and role changes made through the API. Setting the first administrator directly in the database bypasses the application audit trail. Use a change made through the panel to demonstrate an audit event.

## 4. Troubleshoot local problems

```bash
docker compose ps -a
docker compose logs --tail=100 db migrate backend frontend mailpit
docker compose exec -T db pg_isready -U calendar -d calendar
docker ps --format 'table {{.Names}}\t{{.Ports}}'
bash scripts/smoke-test.sh http://localhost:3000
```

| Symptom | What to check |
| --- | --- |
| Docker does not respond | Start the engine and check that `docker version` shows both client and server. |
| A port is already in use | Check `docker ps`. Compose uses host ports 3000, 8000, and 8025 by default. To run a second instance, use a separate project and different host ports. Set `APP_BASE_URL` and `ALLOWED_ORIGINS` to the new frontend address. |
| The frontend is waiting for the backend | Check the `migrate` container, API logs, and PostgreSQL readiness. A successful migration shows `Exited (0)`. |
| Mailpit shows no activation email | Check whether you registered a new address, whether Mailpit is running, and whether the API logs show SMTP delivery. |
| The activation link opens the wrong address | Compare the frontend URL with `APP_BASE_URL`. The default local address is `http://localhost:3000`. |
| The administrator panel is missing | Check that the account is active, the SQL command reported `UPDATE 1`, and you signed in again after the role change. |

## 5. Run the iPhone build

The repository includes an iPhone target built with Capacitor 8. Build and sign it on a Mac with Node.js 22 or later, Xcode 26 or later, and the Xcode command line tools. The project uses Swift Package Manager and targets iOS 15 or later. [Capacitor 8 setup](https://capacitorjs.com/docs/v8/getting-started/environment-setup)

```bash
cd frontend
npm ci
npm run ios:sync
npm run ios:open
```

In Xcode, open the **App** target, select your Apple development team under **Signing & Capabilities**, and choose your iPhone as the run destination. The initial bundle identifier is `com.greeegoryy.dailyflow`. If your team requires a different identifier, update it in both the Xcode target and [the Capacitor configuration](../frontend/capacitor.config.ts). Repeat `npm run ios:sync` after changing the frontend.

The iPhone build uses the Planoriva HTTPS API. Check that the [deployed backend](devops.md#from-commit-to-deployment) includes `capacitor://localhost` in the allowed origins before testing sign-in or task changes against that environment. For a staging build, set `VITE_IOS_API_ORIGIN` to the staging HTTPS origin when running `npm run ios:sync`. The staging activation links must use that origin too.

On the phone, test sign-in, relaunch the app to check session persistence, then create, edit, and delete a test task. For a new account, copy the activation link from the email and tap **Mam link aktywacyjny** (I have an activation link) in the app. A successful Xcode device run is the first milestone. TestFlight and App Store submission require their own signing and release steps.
