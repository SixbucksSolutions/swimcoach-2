#!/usr/bin/env bash
# Runs a command in one of this host's browser slots, and waits while every slot is taken.
#
# Usage: dev/webkit-slot.sh <command> [<argument>...]
#
# The motion cases fail when the processors are busy, so WebKit runs on this host take turns. Every session on the host
# uses the same lock files, so the slots are host-wide. The number of slots is, first found:
#   SWIMCOACH_WEBKIT_SLOTS in the environment
#   the number in ~/.config/swimcoach/webkit-slots
#   1
# Slot 1's lock is /tmp/swimcoach-webkit.lock, the lock 2.0's dev leads used with flock before this script, so the two
# keep each other out. Slot n's is /tmp/swimcoach-webkit.lock.n. SWIMCOACH_WEBKIT_LOCK changes that prefix.
# The command's exit status is this script's.
#
# The command does not inherit the lock, so a process it leaves behind cannot hold a slot forever. The other side of
# that: killing only this script, as kill -9 does, frees the slot at once while the browser may keep running. Stop a
# run with Ctrl+C, or by its process group (kill -- -<pgid>), so the browser stops with it.
set -euo pipefail

if [[ $# -eq 0 ]]; then
  echo "Usage: dev/webkit-slot.sh <command> [<argument>...]" >&2
  exit 2
fi

config=${XDG_CONFIG_HOME:-$HOME/.config}/swimcoach/webkit-slots
slots=${SWIMCOACH_WEBKIT_SLOTS:-}
if [[ -z $slots && -r $config ]]; then
  slots=$(tr -d '[:space:]' < "$config")
fi
slots=${slots:-1}
if [[ ! $slots =~ ^[1-9][0-9]*$ ]]; then
  echo "The number of browser slots MUST be a whole number of at least 1, not \"$slots\"" >&2
  exit 2
fi
prefix=${SWIMCOACH_WEBKIT_LOCK:-/tmp/swimcoach-webkit.lock}

lock_file() {
  if [[ $1 -eq 1 ]]; then echo "$prefix"; else echo "$prefix.$1"; fi
}

said=
while true; do
  for ((n = 1; n <= slots; n++)); do
    exec {fd}>>"$(lock_file "$n")"
    if flock -n "$fd"; then
      [[ -n $said ]] && echo "Browser slot $n of $slots is free; starting" >&2
      # The command does not inherit the lock, so a process it leaves behind cannot hold the slot.
      status=0
      "$@" {fd}>&- || status=$?
      exit "$status"
    fi
    exec {fd}>&-
  done
  if [[ -z $said ]]; then
    echo "All $slots browser slots are taken; waiting for one" >&2
    said=1
  fi
  sleep 1
done
