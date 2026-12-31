#!/bin/sh
# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
# Gives Tote its own account in Postgres, tote_app, with a new password, and writes it into .env. Run it after the database is filled, after
# a copy is put back on a new server, or to change the password; then: docker compose up -d
# .env changes only once the new account has signed in. No password is shown, or passed where the list of processes shows it.
set -eu
umask 077
cd "$(dirname "$0")"
password=$(openssl rand -hex 24)
{ printf "\\set password '%s'\n" "$password"; cat app-role.sql; } | docker compose exec -T db psql -q -U tote -d tote
printf '%s\n' "$password" | docker compose exec -T db sh -c 'read -r PGPASSWORD; export PGPASSWORD; psql -h db -U tote_app -d tote -Atc "SELECT version > 0 FROM tote_state"' | grep -qx t
new=$(mktemp .env.new.XXXXXX)
grep -v '^DATABASE_URL=' .env > "$new" || true
printf 'DATABASE_URL=postgres://tote_app:%s@db:5432/tote\n' "$password" >> "$new"
mv "$new" .env
echo 'Tote has its own account. Now: docker compose up -d'
