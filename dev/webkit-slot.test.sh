#!/usr/bin/env bash
# Proves dev/webkit-slot.sh: one slot runs commands one at a time, two slots run two at once, the command's exit
# status comes back, and a bad number of slots is refused. It uses locks of its own, never the host's.
set -euo pipefail

slot=$(cd "$(dirname "$0")" && pwd)/webkit-slot.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export SWIMCOACH_WEBKIT_LOCK=$work/lock
failed=0

check() {
  if [[ $2 == "$3" ]]; then echo "ok: $1"; else echo "FAILED: $1: expected $3, got $2"; failed=1; fi
}

# Runs two commands at once that each take a second, and prints how many ran at the same moment at most.
most_at_once() {
  rm -f "$work/log"
  for i in 1 2; do
    SWIMCOACH_WEBKIT_SLOTS=$1 "$slot" bash -c "echo + >> '$work/log'; sleep 1; echo - >> '$work/log'" 2>/dev/null &
  done
  wait
  awk '/\+/ { n++; if (n > most) most = n } /-/ { n-- } END { print most }' "$work/log"
}

check "One slot runs two commands one at a time" "$(most_at_once 1)" 1
check "Two slots run two commands at once" "$(most_at_once 2)" 2

status=0
SWIMCOACH_WEBKIT_SLOTS=1 "$slot" bash -c 'exit 7' || status=$?
check "The command's exit status comes back" "$status" 7

status=0
SWIMCOACH_WEBKIT_SLOTS=0 "$slot" true 2>/dev/null || status=$?
check "Zero slots is refused" "$status" 2

mkdir -p "$work/config/swimcoach"
echo 2 > "$work/config/swimcoach/webkit-slots"
check "The config file sets the number of slots" "$(XDG_CONFIG_HOME=$work/config most_at_once '')" 2

exit $failed
