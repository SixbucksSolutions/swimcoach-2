# Runbook: the swap proof on `swimcoach-test`

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 by the T01-S04 dev lead (localswim #0119), for swimcoach's keeper on Terry's laptop.** It puts
> a throwaway stand-in over the test Worker `swimcoach-test` and takes it off again, the way section 4 of 2.0's plan
> swaps 2.0 over 1.0. The results go back to the architect, and into `docs/proofs/swap.md` in `swimcoach-2`.
>
> **The keeper ran it at commit `6638840` on 2026-12-17, and it passed** ([`docs/proofs/swap.md`](../../docs/proofs/swap.md)).
> Changes since, from that run and its review: steps 3 to 5 are one `try`/`finally` block written out in full, with a
> guard on `$Before`; the rollback takes the update mode flag where wrangler offers it; and the note on `probe.ps1`'s
> exit code.

**Step 1 decides between two paths, and one of them is one way for `swimcoach-test`.** If Cloudflare shows the live
2026-11-14 build declaring `Board` through `exports`, the swap runs on it as it is. If it shows `migrations`, or cannot
tell, step 1 first deploys current 1.0 to it, and **after that `swimcoach-test` can no longer go back to its 2026-11-14
build, or to the `migrations` array.** The architect decided both paths on 2026-12-17. Whether the upgrade also needs
Terry's OK is yours to decide before step 1 takes it.

## What it proves

2.0's plan says 2.0 can be deployed as the same Worker as 1.0 and taken off at once, with 1.0's board as it was,
because 2.0 keeps the Durable Object class `Board`, changes nothing about it, and uses an object of a new name. 1.0
declares `Board` through `exports` (SQLite storage, no `migrations` array), so "changes nothing" means the stand-in
repeats that same live entry. This run checks it on `swimcoach-test`, both ways:

1. **Over:** the stand-in deploys onto `swimcoach-test` with the same `exports` entry, and the same address then
   answers with the stand-in's own empty board, from a `Board` object that was empty when the stand-in first opened it.
2. **Back:** `wrangler rollback` to the version recorded first puts 1.0 back, and 1.0's board at a fixed test-clock
   time is byte for byte what it was before.

**Why step 1 checks first.** Cloudflare says "Rollbacks cannot cross a lifecycle change", and that a Worker deployed
with `exports` "cannot return to the legacy `migrations` array". 1.0's config moved from `migrations` to `exports` on
2026-11-13, the day before `swimcoach-test`'s live build was deployed, but which form that deploy used is not
recorded. If it used `migrations`, the stand-in's deploy would convert the Worker one way and the rollback would very
likely be refused. The upgrade path removes the doubt by putting current 1.0 on `exports` first, which is where
production stands and where turn 8 starts.

## The rules of this run

- **Production MUST NOT be touched.** Every `wrangler` command here names `swimcoach-test`, by `--name`, by
  `--env test`, or by the stand-in's config. You MUST NOT run `wrangler deploy` in `C:\Projects\swimcoach` without
  `--env test`: there it deploys production. `probe.ps1` refuses any address but `swimcoach-test`'s.
- **Once step 3 has started, step 5 MUST run**, whatever happened in between, so `swimcoach-test` is never left
  without 1.0. If any step fails, follow [If something fails](#if-something-fails) and nothing else.
- **Nothing else SHOULD use `swimcoach-test` during the run.** The architect confirms no suite is pointed at it
  before you start. A report from elsewhere would change the board and spoil the comparison in step 6.
- **No secret goes into the results.** `probe.ps1` reads `cli-test.json` itself and never prints it.
- **Run it in one PowerShell window, top to bottom**, so the variables set in step 0 stay set. It takes about a
  quarter of an hour. Where that cannot be, set the variables of step 0 again in each call.
- **`probe.ps1` exits 1 on any status but 2xx**, including the `404` this runbook expects from `/__swap-proof` while
  1.0 answers. The status it prints is what each check reads, not its exit code.

## 0. Get ready

```powershell
$Repo1 = 'C:\Projects\swimcoach'                       # 1.0's checkout: scripts\wrangler.ps1 runs from here
$Wr    = Join-Path $Repo1 'scripts\wrangler.ps1'
$Clone = Join-Path $env:TEMP 'swap-proof-0119'
$Spike = Join-Path $Clone 'spikes\swap-proof'
$Rec   = Join-Path $env:TEMP 'swap-proof-0119-records'
$Probe = Join-Path $Spike 'probe.ps1'
$OldApi = '/api/2026-11-14'                             # what swimcoach-test serves before step 1
$Api    = '/api/2026-12-15'                             # what current 1.0 serves
$ExpectedStandIn = 'e143efefded10cb9d3161aa322dc6172204c66fd16cf081e033c3f77628fecbb'

Set-Location $Repo1
git fetch origin
git status --porcelain
"HEAD $(git rev-parse HEAD), origin/main $(git rev-parse origin/main)"
git clone --branch localswim/0119-swap-proof https://github.com/SixbucksSolutions/swimcoach-2.git $Clone
git -C $Clone rev-parse HEAD
New-Item -ItemType Directory -Force $Rec | Out-Null
(Get-FileHash -Algorithm SHA256 (Join-Path $Spike 'expected-state.json')).Hash.ToLowerInvariant()
& $Wr --version
```

- `git status --porcelain` MUST print nothing, and `HEAD` MUST equal `origin/main`. If not, stop and report it:
  1.3 MAY deploy what this checkout holds.
- The hash printed MUST equal `$ExpectedStandIn`. If it does not, the clone's line endings were changed: stop and
  report it.
- Then pick the Durable Object update mode, for the deploy and for the rollback. A recent wrangler defers a Durable
  Object's new code by up to five minutes unless told otherwise; this run wants it at once, where wrangler offers the
  choice:

```powershell
$DoMode = @()
if (& $Wr deploy --help 2>&1 | Select-String -SimpleMatch 'durable-objects-code-update-mode') {
  $DoMode = @('--durable-objects-code-update-mode', 'immediate')
}
$DoModeRollback = @()
if (& $Wr rollback --help 2>&1 | Select-String -SimpleMatch 'durable-objects-code-update-mode') {
  $DoModeRollback = @('--durable-objects-code-update-mode', 'immediate')
}
"Durable Object update mode flag, deploy: $($DoMode -join ' '); rollback: $($DoModeRollback -join ' ')"
```

## 1. Find how `swimcoach-test` declares `Board`, and upgrade it if it must

Nothing before the deploy in 1.3 changes anything.

### 1.1 Record the live build

```powershell
& $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '1-old-status.txt')
& $Wr versions list --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '1-old-versions.txt')
$Live = ((& $Wr deployments status --name swimcoach-test --json 2>$null | Out-String) | ConvertFrom-Json).versions[0].version_id
"Live: $Live"
& $Probe -Path '/healthz' -Out (Join-Path $Rec '1-old-healthz.json')
& $Probe -Path "$OldApi/state" -Out (Join-Path $Rec '1-old-state.json')
```

- Expected: one version at 100%, which is `$Live`, and both probes answer `200` with `stand-in header absent`. If
  the JSON does not parse, set `$Live` by hand from `1-old-status.txt`. A `302`, `401` or `403` means the token in
  `cli-test.json` is not let through: stop and report it.

### 1.2 Read the live version's declaration from Cloudflare

```powershell
& $Wr versions view $Live --name swimcoach-test --json 2>&1 | Out-File -Encoding utf8 (Join-Path $Rec '1-live-version.json')
Select-String -Pattern 'migration|export|durable|Board|storage|sqlite' (Join-Path $Rec '1-live-version.json')
```

Choose the path from what it shows, and write the lines that decided it into the report:

| The version record shows | Path |
| --- | --- |
| `Board` declared through `exports`, as a Durable Object with `sqlite` storage, and no migration tag or `migrations` | **As is:** run `$Path = 'as-is'; $Api = $OldApi`, skip 1.3, and go to step 2 |
| A migration tag or a `migrations` entry, or no declaration of the class at all | **Upgrade:** run `$Path = 'upgrade'`, then 1.3 |

When in doubt, it is the upgrade path.

### 1.3 Upgrade path only: bring `swimcoach-test` up to current 1.0

**This is the one-way step.**

```powershell
& $Wr deploy --env test --message 'swap proof 0119: swimcoach-test to current 1.0' @DoMode 2>&1 |
  Tee-Object (Join-Path $Rec '1-upgrade.txt')
"wrangler exit: $LASTEXITCODE"
& $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '1-new-status.txt')
$deadline = (Get-Date).AddSeconds(90)
do {
  $line = & $Probe -Path "$Api/state" -Out (Join-Path $Rec '1-new-state.json')
  $line
  if ($line -match ': 200,') { break }
  Start-Sleep -Seconds 5
} while ((Get-Date) -lt $deadline)
$keys = { param($f) ((Get-Content -Raw $f | ConvertFrom-Json).milestones | ForEach-Object { "$($_.project)|$($_.milestone)" } | Sort-Object) -join "`n" }
$old = & $keys (Join-Path $Rec '1-old-state.json')
$new = & $keys (Join-Path $Rec '1-new-state.json')
"Milestones before: $(@($old -split "`n" | Where-Object { $_ }).Count), after: $(@($new -split "`n" | Where-Object { $_ }).Count), same: $($old -eq $new)"
```

- Expected: the deploy succeeds and names `swimcoach-test`, a new version is at 100%, `$Api/state` answers `200`
  within 90 seconds, and the last line ends `same: True`: every milestone on the test board survived, read through
  each build's own API date.
- If the deploy fails, check `1-new-status.txt`. If `$Live` is still at 100%, nothing changed: stop and report it.
  That refusal is itself the finding.
- If the milestones differ, stop and report both state files. Do not go on to step 2.

## 2. Record 1.0 as it is

This step changes nothing but, when the board is empty, one marker milestone on it.

```powershell
& $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '2-status.txt')
& $Wr versions list --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '2-versions.txt')
$Status = (& $Wr deployments status --name swimcoach-test --json 2>$null | Out-String) | ConvertFrom-Json
$Status.versions | Format-Table version_id, percentage
$Before = $Status.versions[0].version_id
"Before: $Before"
```

- **Exactly one version MUST be at 100%.** If there are two, a gradual deployment is under way: stop here and report
  it. Nothing has changed.
- `$Before` MUST be `$Live` on the as-is path, and the version 1.3 deployed on the upgrade path.
- If the JSON does not parse, set `$Before` by hand to the version ID that `2-status.txt` shows at 100%.

```powershell
& $Probe -Path '/healthz' -Out (Join-Path $Rec '2-healthz.json')
& $Probe -Path "$Api/state" -Out (Join-Path $Rec '2-state-live.json')
& $Probe -Path '/__swap-proof' -Out (Join-Path $Rec '2-swap-proof.json')
```

- Expected: `/healthz` and the state answer `200` with `stand-in header absent`, and `/__swap-proof` answers `404`
  with `stand-in header absent`. That is 1.0 answering.
- Anything else: stop, run step 7, and report it. Nothing else has changed.

Now make sure the board compared in step 6 is not empty: if it has no milestone, put a marker milestone on it. Then
record the board twice at one fixed test-clock time:

```powershell
$Seeded = $false
if (@((Get-Content -Raw (Join-Path $Rec '2-state-live.json') | ConvertFrom-Json).milestones).Count -eq 0) {
  & $Probe -Method POST -Path "$Api/report" -BodyFile (Join-Path $Spike 'seed-report.json') -Out (Join-Path $Rec '2-seed.json')
  $Seeded = ($LASTEXITCODE -eq 0)
}
"Seeded: $Seeded"
Start-Sleep -Seconds 2
$T = [string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
"T: $T" | Tee-Object (Join-Path $Rec '2-T.txt')
& $Probe -Path "$Api/state" -TestNow $T -Out (Join-Path $Rec '2-board-a.json')
& $Probe -Path "$Api/state" -TestNow $T -Out (Join-Path $Rec '2-board-b.json')
"Milestones at T: $(@((Get-Content -Raw (Join-Path $Rec '2-board-a.json') | ConvertFrom-Json).milestones).Count)"
```

- The board at `T` MUST have at least one milestone, and the two board files MUST have the same SHA-256. If the board
  is still empty, the marker was refused: stop and report `2-seed.json`. If the two files differ, something else is
  writing to the board, or its answer at a fixed time is not stable: stop, run step 7, and report both files.
  Nothing has changed since step 1.

## Steps 3 to 5: one block, so the rollback cannot be skipped

**Steps 3 to 5 MUST be run as the one block below, pasted whole into the same PowerShell window as steps 0 to 2.**
The deploy and the checks of the stand-in are in the `try`; the rollback is in the `finally`, which runs whatever
happens in the `try`, a `throw` or an error included. The sections after it say what each part MUST show.

```powershell
if (-not $Before) { throw '$Before is not set: run step 2 first. Nothing has been deployed.' }
try {
  # Step 3: the dry run, its check, the deploy and its status.
  & $Wr deploy --config (Join-Path $Spike 'wrangler.jsonc') --dry-run 2>&1 | Tee-Object (Join-Path $Rec '3-dry-run.txt')
  if (Select-String -SimpleMatch -Quiet 'no live `exports` entry' (Join-Path $Rec '3-dry-run.txt')) {
    throw 'The dry run does not see the stand-in''s Board export. Nothing has been deployed.'
  }
  & $Wr deploy --config (Join-Path $Spike 'wrangler.jsonc') --message 'swap proof 0119: stand-in' @DoMode 2>&1 |
    Tee-Object (Join-Path $Rec '3-deploy.txt')
  "wrangler exit: $LASTEXITCODE"
  & $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '3-status.txt')

  # Step 4: the checks of the stand-in.
  $deadline = (Get-Date).AddSeconds(90)
  do {
    $line = & $Probe -Path "$Api/state" -Out (Join-Path $Rec '4-state.json')
    $line
    if ($line -match 'stand-in header 0119 stand-in') { break }
    Start-Sleep -Seconds 5
  } while ((Get-Date) -lt $deadline)
  & $Probe -Path '/__swap-proof' -Out (Join-Path $Rec '4-swap-proof.json')
  Get-Content (Join-Path $Rec '4-swap-proof.json')
  & $Probe -Path '/healthz' -Out (Join-Path $Rec '4-healthz.json')
} finally {
  $liveNow = $null
  # Step 5: the rollback, unless 1.0's version is still the live one.
  $liveNow = ((& $Wr deployments status --name swimcoach-test --json 2>$null | Out-String) | ConvertFrom-Json).versions[0].version_id
  "Live before the rollback: ${liveNow}"
  if ($liveNow -ne $Before) {
    & $Wr rollback $Before --name swimcoach-test --message 'swap proof 0119: back to 1.0' --yes @DoModeRollback 2>&1 |
      Tee-Object (Join-Path $Rec '5-rollback.txt')
    "wrangler exit: $LASTEXITCODE"
  } else {
    "Still on ${Before}: nothing to roll back."
  }
  & $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '5-status.txt')
}
```

- `$Before` is checked before the `try`, because `wrangler rollback` with no version rolls back one version further
  than 1.0.
- If the status cannot be read, `$liveNow` is empty, and the rollback runs.

## 3. Deploy the stand-in over `swimcoach-test`

- The dry run MUST list `env.BOARD (Board)` as a Durable Object and MUST NOT print `no live exports entry`. If it
  does, the block throws before the deploy: wrangler does not see the stand-in's `Board` export, and Cloudflare
  reconciles a deploy with no export "against an empty config", which is not documented for 1.0's board. The
  `finally` then finds `$Before` still live and changes nothing. Run step 7 and report it.
- Expected: the deploy succeeds and names `swimcoach-test`, and `3-status.txt` shows one new version at 100%, not
  `$Before`.
- If the deploy fails, keep its whole output: if wrangler or Cloudflare refused it over the `Board` export, that is
  the finding. The `finally` rolls back only if a version other than `$Before` went live.

## 4. Check the address answers with the stand-in

- Expected: within 90 seconds the state answers `200` with `stand-in header 0119 stand-in` and SHA-256
  `$ExpectedStandIn`, and `4-swap-proof.json` shows `"empty": true`, with no `kv_keys` and no `sql_tables` but the
  platform's own.
- A wrong answer here is a result to report. The block goes on to the rollback whatever it shows.

## 5. Roll back to 1.0

- Expected: `5-status.txt` shows `$Before` at 100%.
- If it does not, go to [failure B](#b-the-rollback-in-step-5-fails).

## 6. Check 1.0 is back with its board as it was

```powershell
$deadline = (Get-Date).AddSeconds(90)
do {
  $line = & $Probe -Path '/healthz' -Out (Join-Path $Rec '6-healthz.json')
  $line
  if ($line -match 'stand-in header absent') { break }
  Start-Sleep -Seconds 5
} while ((Get-Date) -lt $deadline)
& $Probe -Path "$Api/state" -TestNow $T -Out (Join-Path $Rec '6-board.json')
& $Probe -Path '/__swap-proof' -Out (Join-Path $Rec '6-swap-proof.json')
$a = (Get-FileHash -Algorithm SHA256 (Join-Path $Rec '2-board-a.json')).Hash
$b = (Get-FileHash -Algorithm SHA256 (Join-Path $Rec '6-board.json')).Hash
"Board before: $a"
"Board after:  $b"
"Same: $($a -eq $b)"
```

- Expected: within 90 seconds `/healthz` answers with `stand-in header absent`, `/__swap-proof` answers `404`, and
  the last line prints `Same: True`.
- If the boards differ, MUST NOT try to repair anything. Report both files.

## 7. Clean up

Only if step 2 put the marker on the board:

```powershell
if ($Seeded) {
  & $Probe -Method POST -Path "$Api/stop" -BodyFile (Join-Path $Spike 'seed-stop.json') -Out (Join-Path $Rec '7-stop.json')
  & $Probe -Path "$Api/state" -Out (Join-Path $Rec '7-state.json')
  Select-String -SimpleMatch -Quiet 'SWAP PROOF 0119' (Join-Path $Rec '7-state.json')
}
```

- Expected, when seeded: the stop answers `2xx` and the last line prints `False`: the marker is gone, and 1.0 still
  writes.
- The stand-in's own object stays in `swimcoach-test`'s namespace with its two keys. 1.0 never opens it, and nothing
  can remove it without code, so it is left.
- Remove the clone with `Remove-Item -Recurse -Force $Clone` once the results are sent. Keep `$Rec` until the
  architect has them.

## 8. Report

Send the architect, as text:

- The clone's commit, wrangler's version and the update mode flag used.
- The path taken in 1.2 and the lines of `1-live-version.json` that decided it, `$Live`, `$Before`, and the
  stand-in's version ID from `3-status.txt`.
- **Every line `probe.ps1` printed**, in order, and the `Same:` line.
- The whole of `1-live-version.json`, `1-upgrade.txt` if there is one, `3-dry-run.txt`, `3-deploy.txt`, `5-rollback.txt`, `4-swap-proof.json`, every
  status file, the `Milestones before` line of 1.3 if it ran, and the `Seeded` and `Milestones at T` lines.
- Any step that did not do what this runbook expects, and what you did about it.

None of these hold a secret. The state and board files hold the test board's milestones, which MAY be
sent if the architect asks.

## If something fails

### Before step 3

Before 1.3's deploy, nothing has changed. After it, `swimcoach-test` runs current 1.0. Either way, nothing else has
changed but perhaps the marker milestone: run step 7 to remove it, then report.

### A. The deploy in step 3 fails

The block's `finally` has already acted on it, and `5-status.txt` shows the outcome.

1. If `$Before` is the only version at 100%, nothing is left deployed: run step 6 and step 7, then report.
2. If any other version is live, the rollback failed: go to failure B.

### B. The rollback in step 5 fails

Take these in order, and stop at the first that leaves 1.0 at 100% in `deployments status`: `$Before` after 1 or 2, the
new version after 3. Then run step 6 and step 7.

1. Run the rollback once more:
   `& $Wr rollback $Before --name swimcoach-test --message 'swap proof 0119: back to 1.0' --yes @DoModeRollback`
2. Deploy the version directly:
   `& $Wr versions deploy "${Before}@100" --name swimcoach-test --message 'swap proof 0119: back to 1.0' --yes`
3. If Cloudflare refuses both, deploy current 1.0 from 1.0's checkout:
   `Set-Location $Repo1; & $Wr deploy --env test @DoMode`. `--env test` MUST be there. On the upgrade path this is
   the same code as `$Before`, as a new version. On the as-is path it is the upgrade of 1.3, done now because the
   rollback failed, and it is one way. Either way it MUST be reported, because the rollback itself failed.
4. If that fails too, stop. Change nothing more, and send the architect every output at once. Production is not
   involved, so `swimcoach-test` can wait for Terry.

### C. Anything else

A check that does not show what this runbook expects is a result: write it down and carry on to the next step,
except that a failure before step 3 stops the run. Never improvise a command that is not in this runbook.
