#!/usr/bin/env bash
#
# Runs the schema tests against a throwaway Postgres instance.
#
#   ./supabase/tests/run.sh
#
# Needs a local Postgres 15+ (for `security_invoker` views). It stands up its
# own cluster in a temp directory, shims the handful of objects Supabase
# normally provides (auth.users, auth.uid(), the realtime publication), applies
# the real migration unmodified, and asserts the consent and RLS rules hold.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="$(mktemp -d)"
PORT="${PGTESTPORT:-55432}"

PGBIN="$(dirname "$(command -v pg_ctl || echo /usr/lib/postgresql/16/bin/pg_ctl)")"
export PATH="$PGBIN:$PATH"

# Postgres refuses to run as root. In a container (CI, Docker) that's exactly
# who we are, so drop to the postgres account for the server commands.
if [ "$(id -u)" -eq 0 ]; then
  RUNAS="postgres"
  chmod 777 "$WORK"
  chown postgres "$WORK"
  run() { su postgres -c "PATH='$PATH' $*"; }
else
  RUNAS="$(whoami)"
  run() { eval "$@"; }
fi

cleanup() {
  run "pg_ctl -D '$WORK/pgdata' stop -m immediate" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "==> initialising scratch cluster"
run "initdb -D '$WORK/pgdata' -A trust" >/dev/null

mkdir -p "$WORK/sock"
[ "$(id -u)" -eq 0 ] && chown postgres "$WORK/sock"
: > "$WORK/pg.log"
[ "$(id -u)" -eq 0 ] && chown postgres "$WORK/pg.log"

run "pg_ctl -D '$WORK/pgdata' -o '-k $WORK/sock -p $PORT -c listen_addresses=' -l '$WORK/pg.log' start -w" >/dev/null

export PGHOST="$WORK/sock" PGPORT="$PORT" PGUSER="$RUNAS"

createdb pftest

echo "==> applying Supabase shim"
psql -q -v ON_ERROR_STOP=1 -d pftest -f "$ROOT/supabase/tests/00_local_shim.sql" >/dev/null 2>&1

echo "==> applying migration"
for migration in "$ROOT"/supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d pftest -f "$migration" >/dev/null
done

echo "==> running tests"
psql -v ON_ERROR_STOP=1 -d pftest -f "$ROOT/supabase/tests/01_schema_test.sql" \
  | grep -Ev '^(GRANT|ALTER TABLE|DO|REVOKE)$'
