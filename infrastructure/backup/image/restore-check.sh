#!/bin/sh
set -eu
umask 077

# Never inherit the production connection. This cluster only accepts a private Unix socket.
archive=${1:?Expected a custom-format pg_dump archive}
work=$(mktemp -d)
cleanup() {
  pg_ctl -D "$work/db" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
initdb -D "$work/db" -A trust -U postgres --no-locale --encoding=UTF8 >"$work/init.log" 2>&1
pg_ctl -D "$work/db" -l "$work/server.log" \
  -o "-k $work -c listen_addresses='' -c shared_buffers=16MB" -w start >/dev/null
# Keep SQL and any row-level diagnostics out of container logs.
if ! pg_restore -h "$work" -U postgres -d postgres --single-transaction \
    --no-owner --no-acl "$archive" >"$work/restore.log" 2>&1; then
  echo 'PostgreSQL restore failed' >&2
  exit 1
fi
valid=$(psql -X -h "$work" -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c '
  SELECT (SELECT count(*) FROM alembic_version) = 1
    AND NOT EXISTS (SELECT 1 FROM tasks t LEFT JOIN users u ON u.id = t.user_id WHERE t.user_id IS NOT NULL AND u.id IS NULL)
    AND NOT EXISTS (SELECT 1 FROM user_sessions s LEFT JOIN users u ON u.id = s.user_id WHERE u.id IS NULL)
' 2>"$work/validation.log")
[ "$valid" = t ] || { echo 'PostgreSQL restore validation failed' >&2; exit 1; }
echo 'PostgreSQL restore and integrity checks passed'
