#!/bin/sh
# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
# A copy of the database every night (cron), kept for 14 days. Nothing old goes unless the new copy is whole.
set -eu
umask 077
to=/var/backups/tote; mkdir -p "$to"; new="$to/tote-$(date +%F-%H%M).dump"
docker exec tote-db-1 pg_dump -U tote -Fc tote > "$new.part"
docker exec -i tote-db-1 pg_restore --list < "$new.part" | grep -q 'TABLE DATA public tote_pages'
mv "$new.part" "$new"
find "$to" -name 'tote-*.dump' -mtime +14 -delete
