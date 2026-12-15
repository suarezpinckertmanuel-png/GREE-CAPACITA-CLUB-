#!/usr/bin/env bash
# Prueba las migraciones y la seguridad en un PostgreSQL local desechable.
# Requiere PostgreSQL 15+ instalado (initdb, pg_ctl, psql). No toca el proyecto real.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-$(dirname "$(command -v initdb || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
DIR="$(mktemp -d)"; PORT="${PORT:-5499}"
RUN=""; [ "$(id -u)" = "0" ] && { chown postgres "$DIR"; RUN="su postgres -c"; }
run() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }
run "$PGBIN/initdb -D $DIR -A trust -U postgres >/dev/null"
run "$PGBIN/pg_ctl -D $DIR -o '-p $PORT -k /tmp' -l $DIR/log -w start >/dev/null"
trap 'run "$PGBIN/pg_ctl -D $DIR -m fast stop >/dev/null"; rm -rf "$DIR"' EXIT
P="psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "create database t"
$P -d t -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do echo "Aplicando $f"; $P -d t -f "$f"; done
$P -d t -f supabase/tests/security_test.sql 2>&1 | grep -E "PASS|FAIL|ERROR" | sed 's/.*NOTICE:  //'
