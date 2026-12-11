# Study Haven: backups, restore and security notes (Phase 11)

Not part of the original six documents; added with the release-preparation work.

## Supported devices

The first release supports **desktop browsers** only (a recent Chrome, Edge, Firefox or Safari with WebGL). Tablet and phone layouts are not tested.

## Backups

`scripts/backup.sh` writes a compressed PostgreSQL dump (custom format) and checks the file can be read back.

```bash
DB_HOST=... DB_PORT=5432 DB_NAME=studyhaven DB_USER=studyhaven DB_PASSWORD=... ./scripts/backup.sh /path/to/backups
```

- Files are named `studyhaven-YYYYmmdd-HHMMSS.dump`, readable by the owner only, and dumps older than `KEEP_DAYS` (default 14) are deleted.
- The PostgreSQL client tools (`pg_dump`, `pg_restore`, `psql`, version 16 or newer) must be installed; set `PG_BIN` if they are not on the path.
- Run it on a schedule (for example a daily cron job) and copy the files **off the server** (object storage or another machine). A backup that lives only on the database host is lost with it.
- Render's managed PostgreSQL may include its own backups depending on the plan; I did not verify the current plan terms, so check the Render dashboard and do not rely on them without confirming. This script works on any plan.
- Backups contain personal data (emails, password hashes, study history). Keep them private and delete old ones.

## Restoring

`scripts/restore.sh` restores into an **empty** database and refuses anything else, so a live database cannot be overwritten by mistake.

1. Stop the backend (or point it at maintenance).
2. Create a new empty database owned by the application user.
3. `DB_NAME=<new database> ... ./scripts/restore.sh <backup-file>`
4. Point `DB_NAME` at the new database and start the backend. Flyway checks the migration history on startup; a healthy `/actuator/health` means the schema matches the application.
5. Keep the old database until you have confirmed the restored data looks right.

### What was verified (2026-12-10, local PostgreSQL 16)

A dump of the end-to-end test database (28 tables) was restored into a fresh database. Row counts matched in every table, a second restore into the now non-empty database was refused, and the backend started and reported healthy against the restored copy. This was not run against a hosted Render database.

## Security review summary (Phase 11)

Checked and already in place: passwords hashed with BCrypt; login, registration, reset and invitation limits; refresh tokens rotated and stored hashed; Origin checks on the cookie endpoints; every data query scoped to the signed-in user or room membership; WebSocket subscriptions and sends checked against room membership; no free-form SQL (only fixed query text with bound parameters); only the two fixed YouTube and Spotify home addresses can be opened in a pop-up window (no user-typed address, no embeds, `frame-src 'none'`); secrets only from the environment (the server refuses a short `JWT_SECRET`).

Added in Phase 11:
- A general request limit as a safety net: 600 requests a minute per signed-in user, 300 a minute per address without a login (`RATE_LIMIT_USER_PER_MINUTE`, `RATE_LIMIT_ADDRESS_PER_MINUTE`). Health checks are not counted.
- A request body cap of 64 KB (`app.max-request-bytes`); larger requests get 413.
- Browser security headers on the frontend (`netlify.toml`): a Content Security Policy that allows only this site's own scripts and no frames, `nosniff`, a referrer policy, a permissions policy, HSTS and no framing. The production build was run under this policy with no violations on any page, including the 3D room.
- React Router upgraded from 6 to 7 to remove four published vulnerabilities. `npm audit` for production dependencies now reports none.

Known limits, not fixed:
- Rate limits, presence and the shared timers live in the memory of one backend instance. Running more than one instance needs a shared store.
- No limit on how many live (WebSocket) connections one person can open.
- `connect-src` in the policy allows any `https:` and `wss:` host because the API address is only known at deploy time. Narrow it to the API address after deploying.
- Emails are only written to the server log (`MAIL_MODE=log`). That log contains working verification and password-reset links, so anyone who can read the production log can take over accounts. Do not launch with it; add a real email provider first.
- The remaining `npm audit` findings are in development tools only (vite/esbuild dev server, vitest). They affect a developer's machine while the dev server is running, not the deployed site.
- Backend dependencies were not scanned for known vulnerabilities (no scanner is available in this environment). Run a dependency check (for example OWASP dependency-check or GitHub Dependabot) before launch.
