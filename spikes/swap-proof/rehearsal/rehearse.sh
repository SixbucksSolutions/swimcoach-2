#!/usr/bin/env bash
# Local rehearsal of the swap under Miniflare (localswim #0119). It proves nothing about
# Cloudflare's versions or rollback; it checks the stand-in's logic before the keeper's run.
#
# old-board.js stands in for "a Worker whose Board object holds a board". It is not 1.0's code.
# Usage: rehearse.sh <wrangler-bin> <scratch-dir>
set -euo pipefail
wrangler=$1
scratch=$2
here=$(cd "$(dirname "$0")/.." && pwd)
port=8799
object=swap-proof-0119-8279b8d8-8e9a-4f1d-81e6-186fbc40fdb2

mkdir -p "$scratch"
config() { # $1 = main file
  cat > "$scratch/wrangler-$(basename "$1" .js).jsonc" <<JSON
{ "name": "swimcoach-test", "main": "$1", "compatibility_date": "2026-12-01",
  "durable_objects": { "bindings": [{ "name": "BOARD", "class_name": "Board" }] },
  "exports": { "Board": { "type": "durable-object", "storage": "sqlite" } } }
JSON
  echo "$scratch/wrangler-$(basename "$1" .js).jsonc"
}
old=$(config "$here/rehearsal/old-board.js")
new=$(config "$here/worker.js")
pid=
run() { # $1 = config, $2 = persist dir
  [ -n "$pid" ] && kill "$pid" && wait "$pid" 2>/dev/null || true
  WRANGLER_SEND_METRICS=false "$wrangler" dev --config "$1" --port $port --persist-to "$2" > "$scratch/dev.log" 2>&1 &
  pid=$!
  for _ in $(seq 1 40); do curl -s -o /dev/null "http://127.0.0.1:$port/" && return; sleep 1; done
  echo "The dev server did not start; see $scratch/dev.log"; exit 1
}
trap '[ -n "$pid" ] && kill "$pid" 2>/dev/null || true' EXIT
rm -rf "$scratch/rehearse" "$scratch/negative"

echo "Rehearsal: old board, stand-in, old board again"
run "$old" "$scratch/rehearse"; curl -s "http://127.0.0.1:$port/?w=FGA-T04"; echo
run "$new" "$scratch/rehearse"
curl -s -o "$scratch/stand-in-state.json" "http://127.0.0.1:$port/api/2026-12-15/state"
cmp "$scratch/stand-in-state.json" "$here/expected-state.json" && echo "Stand-in state matches expected-state.json"
curl -s "http://127.0.0.1:$port/__swap-proof" | tr -d '\n '; echo
run "$old" "$scratch/rehearse"; curl -s "http://127.0.0.1:$port/"; echo

echo "Negative control: a table planted in the stand-in's object MUST read as not empty"
run "$old" "$scratch/negative"; curl -s "http://127.0.0.1:$port/?obj=$object&w=planted"; echo
run "$new" "$scratch/negative"; curl -s "http://127.0.0.1:$port/__swap-proof" | tr -d '\n '; echo
