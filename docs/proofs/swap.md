# The swap proof

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 by the T01-S04 dev lead (localswim #0119).** It records whether 2.0 can be deployed over 1.0 as
> the same Worker and taken off again at once, with 1.0's board as it was (2.0's plan, section 4). The run was made by
> swimcoach's keeper on Terry's laptop, from [`spikes/swap-proof/RUNBOOK.md`](../../spikes/swap-proof/RUNBOOK.md), on the
> test Worker `swimcoach-test`. Production was not touched.

## The answer

**The plan's swap holds, both ways.** On 2026-12-17 at 5:49pm EST the stand-in went over `swimcoach-test` with
1.0's `Board` declaration unchanged, and the address answered with the stand-in's own board, from an object that was
empty when the stand-in first opened it. `wrangler rollback` then put 1.0's recorded version back at once, and
1.0's board at a fixed test-clock time was byte for byte what it was before:
`1c74f482f816e2b9b62d92b170f09f7d08de3534503ad35e9f2e404f3bd16cc4` before and after.

- **What it proves:** a deploy that repeats 1.0's `exports` entry for `Board` is accepted as a code change, 1.0's
  object is left untouched while another Worker version runs, and a rollback across that deploy is allowed.
- **What it does not prove: a large board, or that it always holds.** This was one run. `swimcoach-test`'s board was
  empty, so the run put one marker milestone on it and compared an 806-byte board. It shows the object survived
  untouched. That is not expected to depend on the board's size, but it was not shown with production's board.
- **`swimcoach-test` was not upgraded.** Its live build already declared `Board` through `exports`, so the run took
  the as-is path. It still runs its 2026-11-14 build (API `2026-11-14`), and the "`swimcoach-test` runs an older
  build" limit in 1.0's handoff stands.

## What was tested

- **The stand-in** ([`spikes/swap-proof/worker.js`](../../spikes/swap-proof/worker.js)) exports a Durable Object class
  `Board` and opens one object of a name 1.0 cannot have used, `swap-proof-0119-8279b8d8-8e9a-4f1d-81e6-186fbc40fdb2`.
  Its state route answers a fixed empty board, marked by the `Swimcoach-Swap-Proof` header and `now` = 1111111111.
  `/__swap-proof` reports what the object held when the stand-in first opened it.
- **Its configuration** ([`spikes/swap-proof/wrangler.jsonc`](../../spikes/swap-proof/wrangler.jsonc)) repeats 1.0's
  live declaration of `Board` unchanged: binding `BOARD`, `exports` with SQLite storage, no `migrations` array.
- **Over:** the stand-in deployed onto `swimcoach-test`, and the address answered with the stand-in's board.
- **Back:** `wrangler rollback` to the 1.0 version recorded first, and 1.0's state at one fixed `Swimcoach-Test-Now`
  time compared byte for byte with the state recorded before.
- **The keeper's tools:** the runbook at commit `6638840`, wrangler 4.175.0 through 1.0's `scripts/wrangler.ps1`, with
  `--durable-objects-code-update-mode immediate` on the stand-in's deploy. The rollback did not pass it: the runbook at
  `6638840` gave it only to deploys. It now gives it to the rollback too, where wrangler offers it. 1.0's checkout was clean at
  `origin/main` `b5a4f97`. The keeper's records are in `%TEMP%\swap-proof-0119-records` on Terry's laptop.

## What changed from the plan's wording

**1.0 declares `Board` through `exports`, not `migrations`** (the keeper's reading of 1.0's configuration,
2026-12-17). 1.0's configuration moved to `exports` on 2026-11-13, before any Durable Object was deployed. So the
plan's "add no migration" means, for 2.0: **declare `Board` through `exports`, exactly as 1.0 does.** Cloudflare's
documents, read 2026-12-17:

- A deploy with the same live `exports` entry makes "no namespace changes"
  ([Durable Object class exports](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)).
- "Rollbacks cannot cross a lifecycle change", and a Worker deployed with `exports` "cannot return to the legacy
  `migrations` array" (the same page, and [Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)).
- "Gradual deployments are not supported with `exports`", and lifecycle changes go only through `wrangler deploy`.

## What turn 8's swap MUST carry from this

RFC 2119 keywords, as at the top. These bind turn 8, which deploys 2.0 over production's `swimcoach`.

- **Before deploying, turn 8 MUST read production's live version with `wrangler versions view <id> --name swimcoach
  --json`, and MUST confirm its `script_runtime.exports` is `{"Board":{"type":"durable-object","storage":"sqlite"}}`.**
  This run showed the version record carries it. If it shows anything else, turn 8 MUST NOT deploy, and MUST ask the
  architect.
- **2.0's deploy configuration MUST declare `Board` through `exports` with `"storage": "sqlite"`, exactly as 1.0 does,
  and MUST NOT carry a `migrations` array.** A Worker already on `exports` that is deployed without the entry is
  reconciled "against an empty config", and what that does to 1.0's board is not documented. Wrangler 4.176 only
  warns, with `no live exports entry`. **A dry run MUST show no such warning before the deploy**; the runbook's check
  was shown to fire on a configuration without the entry.
- **Turn 8 MUST NOT make any lifecycle change to `Board`:** no migration, no change to its `exports` entry, no rename,
  no delete. Rollbacks cannot cross one.
- **Turn 8 MUST NOT use a gradual deployment.** Cloudflare does not support one with `exports`, and a split would
  leave two versions answering one address.
- **Turn 8's deploy and rollback SHOULD pass `--durable-objects-code-update-mode immediate`.** Wrangler now defers
  Durable Object code updates by default, by up to 300 seconds (`deferred`, `max_delay` 300 in wrangler 4.176), and
  Cloudflare's pages above do not mention it. Without the flag, a running object can keep the old code for those
  minutes after a deploy or a rollback.
- **2.0 MUST NOT open 1.0's object.** 1.0 never opens 2.0's. The stand-in's object stays in `swimcoach-test`'s
  namespace after the rollback; nothing removes it without code.
- **Steps 3 to 5 of the runbook MUST run as its one `try`/`finally` block**, so the rollback cannot be skipped.

## The local rehearsal

[`spikes/swap-proof/rehearsal/rehearse.sh`](../../spikes/swap-proof/rehearsal/rehearse.sh) runs the same swap under
Miniflare with a small stand-in for "a Worker whose `Board` holds a board" (not 1.0's code). It shows the stand-in's
logic only, not Cloudflare's versions or rollback. It exits non-zero if any of the checks below fails. On 2026-12-17,
with wrangler 4.176.0, it passed:

- The old board's row survived the stand-in and came back unchanged.
- The stand-in's object read as empty, and its state matched `expected-state.json` byte for byte.
- **The negative control:** a table planted in the stand-in's object beforehand read as `"empty": false`. Miniflare's
  own `__miniflare_do_name` table is ignored as the platform's, as Cloudflare's `_cf_*` tables are.

## The keeper's run, step by step

Hashes are SHA-256, shortened to 8 characters except where the comparison needs all 64. Times are EST, with the
record's UTC in parentheses. "Header" is the stand-in's `Swimcoach-Swap-Proof` header.

### 0. Ready

The clone was at `6638840d9c445578c10cba0d446fa4cf47e89f2f`, `expected-state.json` hashed to `e143efef…ecbb` as
expected, and wrangler 4.175.0 offered `--durable-objects-code-update-mode`, so the stand-in's deploy used
`immediate`.

### 1. How `swimcoach-test` declares `Board`: as is

`wrangler versions view` of the live version showed, in Cloudflare's own record:

- `script_runtime.exports`: `{"Board":{"type":"durable-object","storage":"sqlite"}}`, and no `migration_tag` or
  `migrations` anywhere.
- Bindings: `BOARD` (class `Board`, namespace `544698f40fe343f8b4b26cf1a23741bd`), `ASSETS`, `ACCESS_AUD`,
  `ACCESS_TEAM_DOMAIN`, `SWIMCOACH_TEST_CLOCK`. Compatibility date `2026-11-13`, no flags. Named handlers `Board` and
  `handle`. Version number 11, created 2026-11-14 at 5:50pm (22:50:10Z), from wrangler.

So the live build was already on `exports`, and the upgrade in 1.3 was not run. **The version record does carry the
declaration**, so `wrangler versions view --json` is how turn 8 can check production's the same way.

| Request | Status | Bytes | Hash | Header |
| --- | --- | --- | --- | --- |
| `GET /healthz` | 200 | 11 | `4062edaf` | Absent |
| `GET /api/2026-11-14/state` | 200 | 219 | `741849fc` | Absent |

### 2. 1.0 recorded

`$Live` and `$Before` were both `02524bba-57d0-4211-9c05-f7888d322031`, at 100%.

| Request | Status | Bytes | Hash | Header |
| --- | --- | --- | --- | --- |
| `GET /healthz` | 200 | 11 | `4062edaf` | Absent |
| `GET /api/2026-11-14/state` | 200 | 220 | `a6604210` | Absent: no milestones |
| `GET /__swap-proof` | 404 | 67 | `59800d3e` | Absent: 1.0 answering |
| `POST /api/2026-11-14/report` (the marker) | 200 | 117 | `8132e7f6` | Absent: `"added": true` |
| `GET /api/2026-11-14/state` at `T` = 1797547729, twice | 200 | 806 | `1c74f482` | Absent: identical, one milestone |

`T` is 2026-12-17 at 5:48:49pm (22:48:49Z). The board was empty, so the marker went on (`Seeded: True`).

### 3. The stand-in deployed

The dry run listed `env.BOARD (Board)` as a Durable Object and printed no `no live exports entry` warning. The deploy
exited 0 with `Uploaded swimcoach-test`, and version `bb22e6a8-b483-4002-bea3-50a8f8f4e19d` was at 100% at 5:49pm
(22:49:13Z). **No lifecycle change was reported or refused.**

### 4. The address answered with the stand-in

| Request | Status | Bytes | Hash | Header |
| --- | --- | --- | --- | --- |
| `GET /api/2026-11-14/state` | 200 | 277 | `e143efef…ecbb`, equal to `expected-state.json` | `0119 stand-in` |
| `GET /__swap-proof` | 200 | 279 | `ab4ea2ba` | `0119 stand-in` |
| `GET /healthz` | 200 | 17 | `12b34da7` | `0119 stand-in` |

`/__swap-proof` showed the object `swap-proof-0119-8279b8d8-8e9a-4f1d-81e6-186fbc40fdb2` with first look
`sqlite_backed: true`, `kv_keys: []`, `sql_tables: []`, `empty: true`, on visit 2. **On Cloudflare a new SQLite-backed
object showed no table at all**, not even a platform one.

### 5. Rolled back

`wrangler rollback 02524bba…` exited 0 with `SUCCESS Worker Version 02524bba... deployed to 100%`, and the status
showed `02524bba` at 100% with the message `swap proof 0119: back to 1.0`. Its source shows as `Unknown (deployment)`.
**Cloudflare allowed the rollback across the stand-in's deploy.**

### 6. 1.0 back, its board as it was

| Request | Status | Bytes | Hash | Header |
| --- | --- | --- | --- | --- |
| `GET /healthz` | 200 | 11 | `4062edaf` | Absent |
| `GET /api/2026-11-14/state` at `T` | 200 | 806 | `1c74f482` | Absent |
| `GET /__swap-proof` | 404 | 67 | `59800d3e` | Absent |

Board before `1C74F482F816E2B9B62D92B170F09F7D08DE3534503AD35E9F2E404F3BD16CC4`, after the same: `Same: True`.

### 7. Cleaned up

| Request | Status | Bytes | Hash | Header |
| --- | --- | --- | --- | --- |
| `POST /api/2026-11-14/stop` (the marker) | 200 | 57 | `9604b696` | Absent |
| `GET /api/2026-11-14/state` | 200 | 220 | `cba22a3b` | Absent: no marker |

1.0 still wrote after the rollback, and the test board is back to empty. The stand-in's object, with its two keys,
stays in the namespace.

### Where the run differed from the runbook

- **The keeper ran the commands across several PowerShell calls**, not one window, and set the variables again in
  each. **Steps 3 to 5 ran inside one `try`/`finally`, so the rollback could not be skipped.** The runbook now does that
  itself, for turn 8.
- `WRANGLER_HIDE_BANNER=true` was set from step 3 on.
- **`probe.ps1` exits 1 on any status other than 2xx, the expected `404` of `/__swap-proof` included.** That exit is
  not a failure; the printed status is what counts. The runbook now says so.
