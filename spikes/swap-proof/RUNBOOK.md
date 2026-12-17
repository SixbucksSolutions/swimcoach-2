# Runbook: the swap proof on `swimcoach-test`

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 by the T01-S04 dev lead (localswim #0119), for swimcoach's keeper on Terry's laptop.** It puts
> a throwaway stand-in over the test Worker `swimcoach-test` and takes it off again, the way section 4 of 2.0's plan
> swaps 2.0 over 1.0. The results go back to the architect, and into `docs/proofs/swap.md` in `swimcoach-2`.

## What it proves

2.0's plan says 2.0 can be deployed as the same Worker as 1.0 and taken off at once, with 1.0's board as it was,
because 2.0 keeps the Durable Object class name `Board`, adds no migration, and uses an object of a new name. This run
checks that on `swimcoach-test`, both ways:

1. **Over:** the stand-in deploys onto `swimcoach-test` with no migration, and the same address then answers with
   the stand-in's own empty board, from a `Board` object that was empty when the stand-in first opened it.
2. **Back:** `wrangler rollback` to the version recorded first puts 1.0 back, and 1.0's board at a fixed test-clock
   time is byte for byte what it was before.

## The rules of this run

- **Production MUST NOT be touched.** Every `wrangler` command here names `swimcoach-test`, by `--name` or by the
  stand-in's config. You MUST NOT run `wrangler deploy` in `C:\Projects\swimcoach` without `--env test`: there it
  deploys production. `probe.ps1` refuses any address but `swimcoach-test`'s.
- **Once step 2 has started, step 4 MUST run**, whatever happened in between, so `swimcoach-test` is never left
  without 1.0. If any step fails, follow [If something fails](#if-something-fails) and nothing else.
- **Nothing else SHOULD use `swimcoach-test` during the run.** The architect confirms no suite is pointed at it
  before you start. A report from elsewhere would change the board and spoil the comparison in step 5.
- **No secret goes into the results.** `probe.ps1` reads `cli-test.json` itself and never prints it.
- **Run it in one PowerShell window, top to bottom**, so the variables set in step 0 stay set. It takes about ten
  minutes.

## 0. Get ready

```powershell
$Repo1 = 'C:\Projects\swimcoach'                       # 1.0's checkout, for scripts\wrangler.ps1
$Wr    = Join-Path $Repo1 'scripts\wrangler.ps1'
$Clone = Join-Path $env:TEMP 'swap-proof-0119'
$Spike = Join-Path $Clone 'spikes\swap-proof'
$Rec   = Join-Path $env:TEMP 'swap-proof-0119-records'
$Probe = Join-Path $Spike 'probe.ps1'
$Api   = '/api/@API_DATE@'                              # the API date swimcoach-test serves
$ExpectedStandIn = 'e143efefded10cb9d3161aa322dc6172204c66fd16cf081e033c3f77628fecbb'

Set-Location $Repo1
git clone --branch localswim/0119-swap-proof https://github.com/SixbucksSolutions/swimcoach-2.git $Clone
git -C $Clone rev-parse HEAD
New-Item -ItemType Directory -Force $Rec | Out-Null
(Get-FileHash -Algorithm SHA256 (Join-Path $Spike 'expected-state.json')).Hash.ToLowerInvariant()
& $Wr --version
```

- The hash printed MUST equal `$ExpectedStandIn`. If it does not, the clone's line endings were changed: stop and
  report it.
- Then pick the Durable Object update mode. A recent wrangler defers a Durable Object's new code by up to five
  minutes unless told otherwise; this run wants it at once, where wrangler offers the choice:

```powershell
$DoMode = @()
if (& $Wr deploy --help 2>&1 | Select-String -SimpleMatch 'durable-objects-code-update-mode') {
  $DoMode = @('--durable-objects-code-update-mode', 'immediate')
}
"Durable Object update mode flag: $($DoMode -join ' ')"
```

## 1. Record 1.0 as it is

This step changes nothing but one marker milestone on the test board.

```powershell
& $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '1-status.txt')
& $Wr versions list --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '1-versions.txt')
$Status = (& $Wr deployments status --name swimcoach-test --json 2>$null | Out-String) | ConvertFrom-Json
$Status.versions | Format-Table version_id, percentage
$Before = $Status.versions[0].version_id
"Before: $Before"
```

- **Exactly one version MUST be at 100%.** If there are two, a gradual deployment is under way: stop here and report
  it. Nothing has changed.
- If the JSON does not parse, set `$Before` by hand to the version ID that `1-status.txt` shows at 100%.

```powershell
& $Probe -Path '/healthz' -Out (Join-Path $Rec '1-healthz.json')
& $Probe -Path "$Api/state" -Out (Join-Path $Rec '1-state-live.json')
& $Probe -Path '/__swap-proof' -Out (Join-Path $Rec '1-swap-proof.json')
```

- Expected: `/healthz` and the state answer `200` with `stand-in header absent`, and `/__swap-proof` answers `404`
  with `stand-in header absent`. That is 1.0 answering.
- A `404` on the state route means `$Api` is wrong: stop and report it. A `302`, `401` or `403` means the token in
  `cli-test.json` is not let through: stop and report it. Nothing has changed.

Now put a marker milestone on the board, so the board compared in step 5 is not empty, and record the board twice
at one fixed test-clock time:

```powershell
& $Probe -Method POST -Path "$Api/report" -BodyFile (Join-Path $Spike 'seed-report.json') -Out (Join-Path $Rec '1-seed.json')
Start-Sleep -Seconds 2
$T = [string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
"T: $T" | Tee-Object (Join-Path $Rec '1-T.txt')
& $Probe -Path "$Api/state" -TestNow $T -Out (Join-Path $Rec '1-board-a.json')
& $Probe -Path "$Api/state" -TestNow $T -Out (Join-Path $Rec '1-board-b.json')
Select-String -SimpleMatch -Quiet 'SWAP PROOF 0119' (Join-Path $Rec '1-board-a.json')
```

- The seed MUST answer `2xx`, the last line MUST print `True`, and the two board files MUST have the same SHA-256.
  If the two differ, something else is writing to the board, or its answer at a fixed time is not stable: stop, run
  step 6, and report both files. Nothing else has changed.

## 2. Deploy the stand-in over `swimcoach-test`

```powershell
& $Wr deploy --config (Join-Path $Spike 'wrangler.jsonc') --message 'swap proof 0119: stand-in' @DoMode 2>&1 |
  Tee-Object (Join-Path $Rec '2-deploy.txt')
"wrangler exit: $LASTEXITCODE"
& $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '2-status.txt')
```

- Expected: the deploy succeeds and names `swimcoach-test`, and the status shows one new version at 100%, not
  `$Before`.
- If the deploy fails, go to [failure A](#a-the-deploy-in-step-2-fails). Keep its whole output: if wrangler or
  Cloudflare refused it over a migration, that is the finding.

## 3. Check the address answers with the stand-in

```powershell
$deadline = (Get-Date).AddSeconds(90)
do {
  $line = & $Probe -Path "$Api/state" -Out (Join-Path $Rec '3-state.json')
  $line
  if ($line -match 'stand-in header 0119 stand-in') { break }
  Start-Sleep -Seconds 5
} while ((Get-Date) -lt $deadline)
& $Probe -Path '/__swap-proof' -Out (Join-Path $Rec '3-swap-proof.json')
Get-Content (Join-Path $Rec '3-swap-proof.json')
& $Probe -Path '/healthz' -Out (Join-Path $Rec '3-healthz.json')
```

- Expected: within 90 seconds the state answers `200` with `stand-in header 0119 stand-in` and SHA-256
  `$ExpectedStandIn`, and `3-swap-proof.json` shows `"empty": true`, with no `kv_keys` and no `sql_tables` but the
  platform's own.
- **Whatever this step shows, go on to step 4.** A wrong answer here is a result to report, not a reason to stop.

## 4. Roll back to 1.0

```powershell
& $Wr rollback $Before --name swimcoach-test --message 'swap proof 0119: back to 1.0' --yes 2>&1 |
  Tee-Object (Join-Path $Rec '4-rollback.txt')
"wrangler exit: $LASTEXITCODE"
& $Wr deployments status --name swimcoach-test 2>&1 | Tee-Object (Join-Path $Rec '4-status.txt')
```

- Expected: the status shows `$Before` at 100%.
- If it does not, go to [failure B](#b-the-rollback-in-step-4-fails).

## 5. Check 1.0 is back with its board as it was

```powershell
$deadline = (Get-Date).AddSeconds(90)
do {
  $line = & $Probe -Path '/healthz' -Out (Join-Path $Rec '5-healthz.json')
  $line
  if ($line -match 'stand-in header absent') { break }
  Start-Sleep -Seconds 5
} while ((Get-Date) -lt $deadline)
& $Probe -Path "$Api/state" -TestNow $T -Out (Join-Path $Rec '5-board.json')
& $Probe -Path '/__swap-proof' -Out (Join-Path $Rec '5-swap-proof.json')
$a = (Get-FileHash -Algorithm SHA256 (Join-Path $Rec '1-board-a.json')).Hash
$b = (Get-FileHash -Algorithm SHA256 (Join-Path $Rec '5-board.json')).Hash
"Board before: $a"
"Board after:  $b"
"Same: $($a -eq $b)"
```

- Expected: within 90 seconds `/healthz` answers with `stand-in header absent`, `/__swap-proof` answers `404`, and
  the last line prints `Same: True`.
- If the boards differ, MUST NOT try to repair anything. Report both files.

## 6. Clean up

```powershell
& $Probe -Method POST -Path "$Api/stop" -BodyFile (Join-Path $Spike 'seed-stop.json') -Out (Join-Path $Rec '6-stop.json')
& $Probe -Path "$Api/state" -Out (Join-Path $Rec '6-state.json')
Select-String -SimpleMatch -Quiet 'SWAP PROOF 0119' (Join-Path $Rec '6-state.json')
```

- Expected: the stop answers `2xx` and the last line prints `False`: the marker is gone, and 1.0 still writes.
- The stand-in's own object stays in `swimcoach-test`'s namespace with its two keys. 1.0 never opens it, and nothing
  can remove it without code, so it is left.
- Remove the clone with `Remove-Item -Recurse -Force $Clone` once the results are sent. Keep `$Rec` until the
  architect has them.

## 7. Report

Send the architect, as text:

- The clone's commit, wrangler's version and the update mode flag used.
- `$Before`, and the stand-in's version ID from `2-status.txt`.
- **Every line `probe.ps1` printed**, in order, and the `Same:` line.
- The whole of `2-deploy.txt`, `4-rollback.txt`, `3-swap-proof.json`, and the three status files.
- Any step that did not do what this runbook expects, and what you did about it.

None of these hold a secret. `1-board-a.json` and `5-board.json` hold the test board's milestones, which MAY be
sent if the architect asks.

## If something fails

### Before step 2

Nothing has changed but the marker milestone. Run step 6 to remove it, then report.

### A. The deploy in step 2 fails

1. Run `& $Wr deployments status --name swimcoach-test`.
2. If `$Before` is still the only version at 100%, nothing was deployed: run step 5 and step 6, then report.
3. If any other version is live, run step 4, then go on from there.

### B. The rollback in step 4 fails

Take these in order, and stop at the first that leaves `$Before` at 100% in `deployments status`. Then run step 5 and
step 6.

1. Run the same `rollback` command once more.
2. Deploy the version directly:
   `& $Wr versions deploy "$Before@100" --name swimcoach-test --message 'swap proof 0119: back to 1.0' --yes`
3. If Cloudflare refuses both, put the current 1.0 on the test Worker from 1.0's own checkout. This is newer than
   the build `swimcoach-test` ran, so it MUST be reported, but it is 1.0, with the same class and migrations:
   `Set-Location $Repo1; & $Wr deploy --env test`. `--env test` MUST be there.
4. If that fails too, stop. Change nothing more, and send the architect every output at once. Production is not
   involved, so `swimcoach-test` can wait for Terry.

### C. Anything else

A check that does not show what this runbook expects is a result: write it down and carry on to the next step,
except that a failure before step 2 stops the run. Never improvise a command that is not in this runbook.
