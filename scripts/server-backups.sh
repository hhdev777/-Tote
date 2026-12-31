#!/bin/sh
# © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
# Brings the nightly copies of a server (server/backup.sh) to this Mac. Kept for 90 days, in a folder only this user can open.
#   scripts/server-backups.sh root@<server>            now
#   scripts/server-backups.sh root@<server> --daily    now, and by itself every day from here on (--stop ends that)
# The server is only read. A copy that is here is never written over, so what happens to those on the server cannot reach it.
set -eu
umask 077
server=${1:?Say which server: root@<server>}; job=com.tote.server-backups; plist="$HOME/Library/LaunchAgents/$job.plist"
to="${TOTE_BACKUPS:-$HOME/Library/Application Support/tote/server-backups}"; log="$HOME/Library/Logs/tote-server-backups.log"
case "$server" in -*|*[!A-Za-z0-9@._-]*) echo 'That is not the name of a server'; exit 1;; esac
if [ "${2:-}" = --stop ]; then launchctl bootout "gui/$(id -u)/$job" 2>/dev/null || true; rm -f "$plist"; echo 'It no longer runs by itself. The copies stay.'; exit; fi

remote(){ ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 "$server" "$@"; }
say(){ echo "$(date '+%F %T') $1"; }
wrong(){ say "WRONG: $1"; [ -n "${TOTE_QUIET:-}" ] || osascript -e "display notification \"$1\" with title \"Tote backups\"" >/dev/null 2>&1 || true; exit 1; }
fresh(){ find "$to" -name 'tote-*.dump' -mmin -2160 | grep -q .; } # Within a day and a half

mkdir -p "$to"; chmod 700 "$to"
n=0
until rsync -a --ignore-existing -e 'ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15' --include='tote-*.dump' --exclude='*' "$server:/var/backups/tote/" "$to/" 2>/dev/null && sums=$(remote 'cd /var/backups/tote && sha256sum tote-*.dump' 2>/dev/null); do
  n=$((n+1)); if [ "$n" -ge "${TOTE_TRIES:-5}" ]; then # No internet yet, after waking: only worth a word when the copies here get old
    if fresh; then say 'The server cannot be reached. The last copy is recent; it tries again later.'; exit 0; fi
    wrong 'The server cannot be reached, and the last copy here is more than a day old.'
  fi; sleep 60
done
(cd "$to" && printf '%s\n' "$sums" | shasum -a 256 -c --status -) || wrong 'A copy here is not the same as on the server.'
fresh || wrong 'The server made no new copy for more than a day.'
find "$to" -name 'tote-*.dump' -mtime +90 -delete # Only after a new one is here, whole
say "OK: $(find "$to" -name 'tote-*.dump' | wc -l | tr -d ' ') copies here, the last $(ls "$to" | grep '^tote-.*\.dump$' | tail -1)"

if [ "${2:-}" = --daily ]; then
  me=$(cd "$(dirname "$0")" && pwd)/$(basename "$0"); mkdir -p "$(dirname "$plist")"; rm -f "$plist"
  plutil -create xml1 "$plist"
  plutil -insert Label -string "$job" "$plist"
  plutil -insert ProgramArguments -json '[]' "$plist"; for part in /bin/sh "$me" "$server"; do plutil -insert ProgramArguments -string "$part" -append "$plist"; done
  plutil -insert StartCalendarInterval -json '[{"Hour":4,"Minute":15},{"Hour":12,"Minute":15}]' "$plist" # Asleep then: when it wakes
  plutil -insert RunAtLoad -bool true "$plist" # And at sign-in, for a Mac that was off
  plutil -insert ProcessType -string Background "$plist"
  for out in StandardOutPath StandardErrorPath; do plutil -insert $out -string "$log" "$plist"; done
  launchctl bootout "gui/$(id -u)/$job" 2>/dev/null || true; launchctl bootstrap "gui/$(id -u)" "$plist"
  echo "It runs by itself every day. What it did: $log"
fi
