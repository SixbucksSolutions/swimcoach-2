# 2.0 at a real address

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-18 by the T04-S04 dev lead (localswim #0137), for swimcoach's keeper on Terry's laptop.** It puts 2.0
> on the test Worker `swimcoach-test`, behind the real Cloudflare Access, and runs the API suite's 41 clock-free cases
> there (2.0's plan, turn 4). The keeper runs it in cmd on Windows. The architect relays it and the results.
> Production MUST NOT be touched. The steps follow what turn 1's [swap proof](swap.md) found on the same Worker.
>
> **Extended 2026-12-18 by the T05-S02 dev lead (localswim #0139)** with [Turn 5's run](#turn-5s-run-the-finished-page):
> the finished page on `swimcoach-test`, the browser suite there, 225 of 225, then 1.0 put back, pass or fail. It
> keeps every rule of the first run, and closes two gaps the last review found in
> [Putting 1.0 back](#putting-10-back). **Its run 1 passed 224 of 225, and 1.0 was put back**
> ([Turn 5's run 1](#turn-5s-run-1-224-of-225-and-10-put-back)).
>
> **Extended 2026-12-18 by the T06-S02 dev lead (localswim #0146)** with [Fewer round trips](#fewer-round-trips):
> what preloading the page's modules does to a reload behind a delay proxy, and to the UX-154 sign-in cases.

## The answer

**Proven, by run 3 on 2026-12-18 at commit `6f9df29`, from 10:08am to 10:16am EST.** 2.0 served `swimcoach-test`'s
real address behind the real Cloudflare Access, with the test clock off, and the API suite's clock-free tier passed
there, 41 of 41. The store's `sc2_` names held beside the tables 1.0's class had left in 2.0's object, and the brief
overlap of the two versions after the deploy cost no `500` this time. 1.0 was then put back
([The keeper's run](#the-keepers-run)).

Runs 1 and 2 failed at step 5, and run 2's log showed why. 18 seconds after the deploy, 2.0's object still ran
1.0's class, and by 48 seconds it ran 2.0's. 2.0's object held tables 1.0's class had made, under the plain names
2.0's store then used, in run 2's first seconds or already in run 1. `CREATE TABLE IF NOT EXISTS` kept those tables,
and 2.0's queries failed on them. **This pull request changes 2.0's store so that it cannot happen again:** every
table and index it makes is named `sc2_` (design 2.5), and its tests run it beside such tables.

## What it proves

- **2.0's Worker deploys over `swimcoach-test` and answers at its address**, with the `Board` class declared exactly
  as the live 1.0 declares it.
- **The real Access lets the service token through, and 2.0's own check of Access's assertion accepts it**, with the
  team domain and the AUD tag of `wrangler.jsonc`'s `env.test`. The local service can only stand in for both
  (`tools/local-service/README.md`).
- **All 41 clock-free cases of the API suite pass at that address**, API-080 included.

It does not prove the timed cases, the page or the command at a real address. Turn 5 (#0139) puts the finished page
on `swimcoach-test` and runs the browser suite there ([Turn 5's run](#turn-5s-run-the-finished-page)).

## Why the test clock is off for this run

**One of the 41, API-080, passes only where the test clock is off.** It sends `Swimcoach-Test-Now` and expects
`400 test_clock_disabled`, as production MUST answer (`contract/api.md` section 9). `wrangler.jsonc`'s `env.test`
turns the test clock on, so deployed as the file stands, `swimcoach-test` would show 40 of 41. The local service
shows it: on 2026-12-18 at 9:20am EST, the clock-free tier passed 41 of 41 with the test clock off, and 40 of 41 with
`--test-clock`, API-080 the one failure.

**So the deploy adds `--var SWIMCOACH_TEST_CLOCK:off`.** It changes no file and deploys the same build. 2.0 turns the
test clock on only for the exact value `on`, and every other value means production's behavior (`api.md` 9), so
`swimcoach-test` then answers as production does. The 41 cases are the ones that MAY run against production, so they
run here as they would there. Step 5 checks that the switch is off before the suite runs. The architect agreed to
this on 2026-12-18.

**The flag is a one-off, for this run alone.** No later deploy SHOULD pass it. While 2.0 is deployed, the live
version record of `swimcoach-test` differs from `wrangler.jsonc`'s `env.test` in **one var, `SWIMCOACH_TEST_CLOCK`**:
`off` in the record, `on` in the file. That difference comes from this run, and is not drift. Step 7 puts 1.0 back at
the end of every run, so the difference goes with it.

## The rules of every run

These rules bind both runs, turn 4's (#0137, steps 0 to 8) and [turn 5's](#turn-5s-run-the-finished-page) (#0139,
steps T0 to T8). Where a rule names a step, turn 5's step of the same number, with a `T`, is meant too.

- **Production MUST NOT be touched.** Every `wrangler` command here names `swimcoach-test`, and the dry run and the
  deploy name it twice, by `--env test` and by `--name swimcoach-test`. Wrangler takes the name from `--name` first.
  `wrangler deploy` without `--env test` deploys production's configuration: it MUST NOT be run. Step 3 shows,
  before anything is deployed, that `--env test` reached Wrangler.
- **Wrangler MUST be the one 2.0 pins, 4.176.0, from the clone's own `node_modules`, and every `%WR%` line MUST run
  with the clone as the current folder.** `%WR%` runs it through the keeper's own wrapper, 1.0's
  `scripts\wrangler.ps1` on the laptop, which gives Wrangler the keeper's Cloudflare credentials for that one run and
  runs `npx wrangler` in the current folder. This document names no credential. **The wrapper needs PowerShell 7**,
  so `%WR%` runs it with `pwsh`, not `powershell`. **It never changes folder**, so a `%WR%` line run anywhere but
  `%CLONE%` would not find the clone's Wrangler, and `npx` MAY fetch one from the registry. Step 1's `%WR% --version`
  is the proof that it is the clone's Wrangler. If it prints anything but `4.176.0`, stop and tell the architect:
  1.0's Wrangler or configuration MUST NOT be what deploys.
- **How arguments reach Wrangler, by the keeper's reading of the wrapper on 2026-12-18:** it declares no parameters,
  so every argument stays in `$args`, and it passes them on to `npx wrangler` in order, a spaced argument as one. Its
  exit status is `npx`'s own, so Wrangler's code comes back. A missing credential file makes it exit 1 before
  Wrangler runs. The run still checks what matters: step 3's dry run shows that `--env test` and `--var` arrived,
  and step 4's status shows that the message arrived in one piece.
- **A `--message` text MUST NOT contain `&`, `|`, `^`, `%`, `<`, `>` or a double quote.** `npx` is a `.cmd` file, so
  cmd parses the arguments once more on the way to Wrangler. The messages in this document contain none of them once
  cmd has expanded `%RUN%`, which [Putting 1.0 back](#putting-10-back) uses and which MUST be set first.
- **The `wrangler exit` lines count, but they do not decide alone.** What Wrangler printed and what `deployments
  status` shows decide each step.
- **A `.json` record written through the wrapper MAY hold a line that is not JSON**, such as a warning. It is still
  read with `type`, and the warning is reported with it.
- **Nothing else SHOULD use `swimcoach-test` during the run.** The architect confirms that no suite is pointed at it
  before the keeper starts.
- **Once step 4 has deployed, every run ends with 1.0 back, pass or fail.** 2.0 sits on `swimcoach-test` only for
  the minutes of the run (step 7, and [What is left](#what-is-left-on-swimcoach-test-afterwards) says why). If any
  step from 4 on fails, follow [Putting 1.0 back](#putting-10-back) at once and nothing else.
- **No secret, account ID, address or version ID goes into the report.** Step 5's probe and the suite read
  `cli-test.json` themselves and never print it. Before sending output, remove the `workers.dev` address and every
  version ID from it, and write `<removed>` where each was.
- **Run it in one cmd window, top to bottom**, so the variables set in step 0 stay set. Where that cannot be, set them
  again in each window. The commands are for typing into cmd, not for a batch file.
- **Never improvise a command that is not in this document.** A check that does not show what it expects is a
  result: write it down, then do what that step says.

## 0. Get ready

The architect gives the commit to check out: the merge commit of this document's pull request on `main`.

```bat
set "RUN=0137"
set "COMMIT=<the merge commit the architect gives>"
set "CLONE=%TEMP%\swimcoach-2-0137"
set "REC=%TEMP%\swimcoach-2-0137-records"
set "CFG=%USERPROFILE%\.secrets\swimcoach\cli-test.json"
set "WRANGLER_HIDE_BANNER=true"
git clone -c core.autocrlf=false https://github.com/SixbucksSolutions/swimcoach-2.git "%CLONE%"
git -C "%CLONE%" checkout --detach %COMMIT%
git -C "%CLONE%" rev-parse HEAD
mkdir "%REC%"
cd /d "%CLONE%"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Projects\swimcoach\scripts\wrangler.ps1"
node --version
```

- **Every `%WR%` line from here on MUST run in `%CLONE%`.** If the window changes folder, run `cd /d "%CLONE%"` again
  first.

- `rev-parse` MUST print `%COMMIT%` in full, and `node --version` MUST print `v26.` and more. If not, stop and report it.
- `core.autocrlf=false` keeps the files' LF line endings, so the page deployed is byte for byte the page CI built.
- `cli-test.json` is the file the swap proof used: `swimcoach-test`'s address and Access's service token, in the
  command's shape (`contract/cli.md` section 5).

## 1. Install and build the page

```bat
npm ci
npm ci --prefix acceptance
npm run build
%WR% --version
```

- Both installs MUST end without an error. `npm run build` MUST end with `Built the page in` and the clone's
  `dist\page` folder.
- **`%WR% --version` MUST print `4.176.0`**, which shows that the wrapper runs the clone's own Wrangler. If it prints
  anything else, stop and report it. Nothing has changed.

## 2. Record what `swimcoach-test` runs now

Nothing in steps 0 to 3 changes anything.

```bat
%WR% deployments status --name swimcoach-test > "%REC%\2-status.txt" 2>&1
type "%REC%\2-status.txt"
```

- **Exactly one version MUST be at 100%.** If two are, a gradual deployment is under way: stop and report it.
- Set `BEFORE` to that version's ID, by hand from the output. It is the version step 4 replaces, and the one
  [Putting 1.0 back](#putting-10-back) restores. `2-status.txt` keeps it in the keeper's records, so it can be
  found again if the window closes:

```bat
set "BEFORE=<the version ID at 100%>"
%WR% versions view %BEFORE% --name swimcoach-test --json > "%REC%\2-live-version.json" 2> "%REC%\2-live-version.err"
type "%REC%\2-live-version.json"
type "%REC%\2-live-version.err"
node -e "<the probe of step 5, as written there>"
```

Type the probe in full: it is the one-line `node -e` command in step 5. Expected here: `Host is swimcoach-test: true`,
and a `State:` status other than `200`. The swap proof found `swimcoach-test` running 1.0's 2026-11-14 build, which
serves `/api/2026-11-14` and not `/api/2026-12-15`, so `404` is expected. If the first line says `false`,
`cli-test.json` names another Worker: stop and report it. A `302`, `401` or `403` means Access did not let the token
through: stop and report it. Run 3 read `State: 404; with the test clock header: 404` here.

- **Run this block once.** Run again, it rewrites `2-live-version.json` with whatever version is live then. Where a
  later step says to run step 2's probe, run the `node -e` line alone.

## 3. Check `env.test` against the live version record

**`wrangler.jsonc`'s `env.test` MUST be checked against `swimcoach-test`'s live version record before deploying**
(`docs/design.md` section 4.2). Open the clone's `wrangler.jsonc` beside `2-live-version.json`, and check each row:

| What | The live record MUST show | If it does not |
| --- | --- | --- |
| How `Board` is declared | `script_runtime.exports` exactly `{"Board":{"type":"durable-object","storage":"sqlite"}}`, as `env.test`'s `exports` says, and no `migration_tag` or `migrations` anywhere | Stop: a deploy could make a lifecycle change, and a rollback cannot cross one |
| The `BOARD` binding | A Durable Object binding named `BOARD` of the class `Board` | Stop |
| The `ASSETS` binding | An assets binding named `ASSETS` | Stop |
| `ACCESS_TEAM_DOMAIN` | A text binding whose value is exactly `env.test`'s `ACCESS_TEAM_DOMAIN` | Stop: 2.0 would answer every request with `401` |
| `ACCESS_AUD` | A text binding whose value is exactly `env.test`'s `ACCESS_AUD` | Stop, for the same reason |
| `SWIMCOACH_TEST_CLOCK` | A text binding, `on` | Report it, and go on: this run deploys `off` anyway |
| Anything else | No other binding, secret, route or cron trigger | Stop, and report the names only, never a value |
| `compatibility_date` | Not later than `2026-12-16`, the file's. The swap proof read `2026-11-13`, and an earlier date is expected | Stop if it is later |

The record's `main_module`, handlers and version metadata are expected to differ: they are 1.0's code, which 2.0
replaces. **A `Stop` here changes nothing.** The architect corrects the file first (design 4.2).

Then the dry run, which also checks the deploy has `Board`'s export:

```bat
%WR% deploy --config "%CLONE%\wrangler.jsonc" --env test --name swimcoach-test --var SWIMCOACH_TEST_CLOCK:off --dry-run > "%REC%\3-dry-run.txt" 2>&1
type "%REC%\3-dry-run.txt"
findstr /c:"no live" "%REC%\3-dry-run.txt"
node -e "const fs=process.getBuiltinModule('fs');const w=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/^\s*\/\/.*$/gm,''));const t=w.env.test.vars.ACCESS_AUD,p=w.vars.ACCESS_AUD;const m=/env\.ACCESS_AUD \(\x22([0-9a-f]+)/.exec(fs.readFileSync(process.argv[1],'utf8'));console.log('ACCESS_AUD deployed: '+(!m?'not shown':t.startsWith(m[1])&&!p.startsWith(m[1])?'env.test':p.startsWith(m[1])?'top level, which is production':'neither'))" "%REC%\3-dry-run.txt"
```

- **The last line MUST print `ACCESS_AUD deployed: env.test`.** The check reads the clone's `wrangler.jsonc` and
  the start of the `env.ACCESS_AUD` value the dry run shows, and prints only which configuration that value is
  from, never the value. `env.test`'s AUD tag and the top level's differ from their first character, so this shows
  that `--env test` reached Wrangler. **Any other answer is a stop: nothing has been deployed.** `top level, which is
  production` means `--env test` was lost on the way, and the deploy would go to production. The dry run does not
  print the Worker's name, so this is the check that stands for it. On this host, on 2026-12-18, it printed
  `env.test` for this dry run, and `top level, which is production` for the same dry run without `--env test`.

- The dry run MUST read the assets from the clone's `dist\page`, MUST list `env.BOARD (Board)` as a Durable Object,
  `env.ASSETS`, `env.ACCESS_TEAM_DOMAIN`, `env.ACCESS_AUD` and `env.SWIMCOACH_TEST_CLOCK`, and MUST end with
  `--dry-run: exiting now.`
- **`env.SWIMCOACH_TEST_CLOCK` MUST show `("(hidden)")`**, which is how Wrangler 4.176 shows a value given by
  `--var`. `("on")` means the flag did not arrive through the wrapper and the file's value would deploy: stop and
  report it. On this host, on 2026-12-18, the same dry run showed `("on")` without the flag and `("(hidden)")` with it.
- **`findstr` MUST print nothing.** A `no live exports entry` warning means Wrangler does not see `Board`'s export,
  and a deploy without it is reconciled "against an empty config" (the swap proof): stop and report it.

## 3a. Watch the Worker's log, in a second window

After step 3 has passed, and just before step 4, open a second cmd window and start the log. Leave it running until
step 7 has put 1.0 back:

```bat
set "CLONE=%TEMP%\swimcoach-2-0137"
set "REC=%TEMP%\swimcoach-2-0137-records"
set "WRANGLER_HIDE_BANNER=true"
cd /d "%CLONE%"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Projects\swimcoach\scripts\wrangler.ps1"
%WR% tail swimcoach-test --format pretty >> "%REC%\tail.txt" 2>&1
```

- **`tail` names the Worker as its first argument, not with `--name`**, which Wrangler 4.176's `tail` refuses with
  `Unknown argument: name`. It names `swimcoach-test` without `--env`, so it cannot reach production.
- It runs through the same wrapper, from `%CLONE%`, as every `%WR%` line does. It writes one entry per request to
  `tail.txt`, with what the Worker logged and any exception. 2.0 logs the cause of every `500` there, after
  `The request failed unexpectedly.` (`server/worker/handle.ts`), and never in the answer's body. Its first run here,
  on 2026-12-18, logged that line with a stack and no message, so this log is how the next run sees the error whole.
- **If the tail ends by itself**, at the deploy or later, run the same `%WR% tail` line again at once in that window.
  `>>` adds to the file, so nothing is lost. Write down the time it ended.
- End it with Ctrl+C in that window when the run is over. `npx` is a `.cmd` file, so cmd MAY then ask
  `Terminate batch job (Y/N)?`, and the question MAY be written into `tail.txt` instead of showing: type `Y` and
  Enter either way. Then run `type "%REC%\tail.txt"` there.
- **Before any of it is sent, remove from it:** the address of every request, and any version ID, account ID, Ray ID
  or other identifier, writing `<removed>` in each place. Nothing else in it is secret: 2.0 logs no header and no
  body. If a line shows anything that looks like a token or a secret, MUST NOT send that line, and tell the architect
  that it was there.

## 4. Deploy 2.0 to `swimcoach-test`

```bat
%WR% deploy --config "%CLONE%\wrangler.jsonc" --env test --name swimcoach-test --var SWIMCOACH_TEST_CLOCK:off --message "localswim 0137: 2.0 at a real address" --durable-objects-code-update-mode immediate > "%REC%\4-deploy.txt" 2>&1
echo wrangler exit %ERRORLEVEL%
type "%REC%\4-deploy.txt"
node -e "const fs=process.getBuiltinModule('fs');const w=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/^\s*\/\/.*$/gm,''));const t=w.env.test.vars.ACCESS_AUD,p=w.vars.ACCESS_AUD;const m=/env\.ACCESS_AUD \(\x22([0-9a-f]+)/.exec(fs.readFileSync(process.argv[1],'utf8'));console.log('ACCESS_AUD deployed: '+(!m?'not shown':t.startsWith(m[1])&&!p.startsWith(m[1])?'env.test':p.startsWith(m[1])?'top level, which is production':'neither'))" "%REC%\4-deploy.txt"
%WR% deployments status --name swimcoach-test > "%REC%\4-status.txt" 2>&1
type "%REC%\4-status.txt"
```

- **Check these first, before anything else:** the deploy's output MUST say `Uploaded swimcoach-test`, name no other
  Worker, and the check MUST print `ACCESS_AUD deployed: env.test`, as in step 3. If either fails, go to
  [Putting 1.0 back](#putting-10-back) at once, and report it as the first thing. If the output names `swimcoach`
  alone, production was deployed: stop, change nothing more, and tell the architect at once.
- Then: `wrangler exit 0`, and in `4-status.txt` one version at 100% that is not `%BEFORE%`, whose message is
  `localswim 0137: 2.0 at a real address` in full. A message cut at its first space means the wrapper split a quoted
  argument: report it with the rest.
- **`--durable-objects-code-update-mode immediate`** is there because Wrangler 4.176 otherwise defers a Durable
  Object's new code by up to 300 seconds (the swap proof).
- If the deploy fails and `4-status.txt` shows `%BEFORE%` alone at 100%, nothing changed: report the output and stop.
  If any other version is at 100%, go to [Putting 1.0 back](#putting-10-back).

Set `AFTER` to the new version's ID, and read its record:

```bat
set "AFTER=<the new version ID at 100%>"
%WR% versions view %AFTER% --name swimcoach-test --json > "%REC%\4-new-version.json" 2> "%REC%\4-new-version.err"
type "%REC%\4-new-version.json"
```

- Expected: `script_runtime.exports` unchanged from step 3, the same `BOARD`, `ASSETS`, `ACCESS_TEAM_DOMAIN` and
  `ACCESS_AUD` bindings, `SWIMCOACH_TEST_CLOCK` `off`, and `compatibility_date` `2026-12-16`. Anything else is a
  failure: go to [Putting 1.0 back](#putting-10-back).
- **`off` is the one difference from `env.test` this record MUST show**, and it is this run's flag, not drift
  ([Why the test clock is off for this run](#why-the-test-clock-is-off-for-this-run)).

## 5. Check that 2.0 answers, with the test clock off

The probe reads `cli-test.json` itself, refuses any host but `swimcoach-test`'s, and prints two statuses and nothing
else: a `GET` of the state, and the same with the test clock header.

```bat
node -e "const c=JSON.parse(process.getBuiltinModule('fs').readFileSync(process.env.CFG,'utf8').replace(/^\uFEFF/,''));const base=c.url.replace(/\/+$/,'');const ok=new URL(base).hostname.startsWith('swimcoach-test.');console.log('Host is swimcoach-test: '+ok);if(!ok)process.exit(3);const h={'CF-Access-Client-Id':c.access_client_id,'CF-Access-Client-Secret':c.access_client_secret};const s=base+'/api/2026-12-15/state';Promise.all([fetch(s,{headers:h,redirect:'manual'}),fetch(s,{headers:{...h,'Swimcoach-Test-Now':'1794573043'},redirect:'manual'})]).then(([a,b])=>console.log('State: '+a.status+'; with the test clock header: '+b.status))"
```

- Expected:

```text
Host is swimcoach-test: true
State: 200; with the test clock header: 400
```

- **If the first status is `404` or `500`, or the line is a mixed pair, wait 30 seconds, and run the probe again, up
  to 10 times: 5 minutes in all**, as long as Wrangler's longest deferred update of a Durable Object's code. Wait with this, which works
  without a console too, where cmd's `timeout` was refused:

```bat
powershell -NoProfile -Command Start-Sleep 30
```

- **A mixed pair**, one `200` and one `404` in a single probe line, means both versions still answer, each request
  reaching one or the other. It counts as not yet, and is retried like a `404`. Run 3's first probe read
  `State: 200; with the test clock header: 404`, and the next read `200` and `400`.
- **The first tries after the deploy MAY be `500`, for up to a minute or two.** `404` is 1.0 still answering. A
  `500` whose log entry in `tail.txt` says `The RPC receiver does not implement the method "state"` is 2.0's Worker
  calling the board's Durable Object while that object still runs 1.0's class (run 2). That is expected, and the
  retry waits it out. A `500` with any other error is still retried, and reported.
- **Report every probe line with the time it ran**, in `h:mmam` form.
- **If it is still not `State: 200; with the test clock header: 400` after 5 minutes, that is a failure:** keep the
  log of step 3a running, and go to [Putting 1.0 back](#putting-10-back).
- `with the test clock header: 200` means the switch is on, and API-080 would fail: go to
  [Putting 1.0 back](#putting-10-back).
- A `302`, `401` or `403` means Access, or 2.0's check of its assertion, refused the token: keep the output, go to
  [Putting 1.0 back](#putting-10-back), and report it.

## 6. Run the API suite's clock-free tier

```bat
node acceptance\api\run.ts --config "%CFG%" --suite clock-free > "%REC%\6-api-clock-free.txt" 2>&1
echo suite exit %ERRORLEVEL%
type "%REC%\6-api-clock-free.txt"
```

**A pass is `suite exit 0`**, and the output is a first line `▶ swimcoach API acceptance (clock-free, run <run>)`,
then 41 lines that start with two spaces, `✔` and a case ID from `API-001` to `API-080`, then these, where `<run>` is
the run's own ID and the times are this run's:

```text
✔ swimcoach API acceptance (clock-free, run <run>) (<ms>ms)
ℹ tests 41
ℹ suites 1
ℹ pass 41
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms <ms>
```

That is what the same tier printed on the local service from this checkout, on 2026-12-18 at 9:20am EST. A console
MAY draw `✔` and `ℹ` as other characters; the counts and the exit status are what count.

- **The tier writes only projects named `zz acceptance <run>`**, never sends `needs_me`, never makes a card red, and
  ends by stopping every `zz acceptance` milestone still listed (`acceptance/README.md`). It needs no other cleanup.
- **If any case fails, MUST NOT run it again to get a pass.** Keep `6-api-clock-free.txt`, and go on to step 7.

## 7. Put 1.0 back, pass or fail

**Whatever step 6 showed, put 1.0 back now** by [Putting 1.0 back](#putting-10-back), in the first window, and run
step 2's probe, the `node -e` line alone, once more, as it says. If 1.0 has already been put back because an earlier
step failed, that is this step. Then end the log of step 3a with Ctrl+C.

- 1.0's board object sets a daily alarm, and while 2.0 is deployed it could wake under 2.0's class
  ([What is left](#what-is-left-on-swimcoach-test-afterwards)). So 2.0 MUST NOT stay on `swimcoach-test` after
  the run. Turn 5 (#0139) deploys 2.0 there again.
- Expected: `8-status.txt` shows `%BEFORE%` alone at 100%, and the probe reads as it did in step 2,
  `State: 404; with the test clock header: 404`, once 1.0 alone answers. Until then it is retried as step 5 retries.

## 8. Report

Send the architect, as text, with every address and version ID removed:

- `%COMMIT%`, Wrangler's version and Node's.
- The whole of `2-live-version.json`, `2-live-version.err` and `4-new-version.json`, and the rows of step 3's table
  as checked, each with what the record showed.
- The probe's lines from step 2 and step 5.
- The whole of `3-dry-run.txt`, `4-deploy.txt`, `2-status.txt`, `4-status.txt` and `6-api-clock-free.txt`, and the
  `wrangler exit` and `suite exit` lines.
- From `tail.txt`, with what step 3a says removed: every entry with a `500`, an exception, an error or
  `The request failed unexpectedly.`, whole; the time of each time the tail ended by itself; and how many entries
  there are in all.
- **Step 7's rollback, which is part of the run:** the `echo Before:` and `wrangler exit` lines, the whole of
  `8-rollback.txt` and `8-status.txt`, and of `8-versions-deploy.txt` if it ran, and the probe's lines after it,
  with the time each ran.
- Any step that did not do what this document expects, and what was done about it.

**Keep the clone and `%REC%` until the architect has the results and says the run is done.** Every `%WR%` line,
those of [Putting 1.0 back](#putting-10-back) included, runs in the clone. Then remove the clone with `cd /d %TEMP%`
and `rd /s /q "%CLONE%"`. If the clone is gone and 1.0 has to be put back, clone it again at `%COMMIT%` as step 0
does, and `cd /d "%CLONE%"`, before any `%WR%` line.

## What is left on `swimcoach-test` afterwards

**After every run, pass or fail, `swimcoach-test` is 1.0 at `%BEFORE%`, as step 2 or T2 found it.** 2.0 is on it
only for the minutes between step 4 and step 7, or T4 and T7. Turn 5's run (#0139) deploys the finished page there from
`wrangler.jsonc` as it stands ([Turn 5's run](#turn-5s-run-the-finished-page)).

- `swimcoach-test` answers with 1.0 again, as in step 2. Its live record is 1.0's, so the `off` of turn 4's flag
  is no longer there. Turn 5's run passes no flag.
- **Turn 5's run writes nothing to any board**: the browser suite answers the page's polls itself. What it leaves is
  turn 4's, below.
- 2.0's own board object, `swimcoach-2.0-board`, stays in the namespace. Its `sc2_` tables hold no milestone after a
  pass, since the tier stopped what it wrote; after a failure, at most what the suite wrote before it stopped.
- **That object also holds the tables 1.0's class made in it** in runs 1 and 2. 1.0's class MAY run in it again, and
  not only in the first seconds after a deploy: 2.0's `Board` sets a daily alarm, so once 1.0 is put back, that
  alarm fires under 1.0's class within about a day. 2.0's store ignores what 1.0's class makes there: it never reads,
  changes or drops a table not named `sc2_` (design 2.5). Nothing removes those tables.
- **2.0 never opens 1.0's board object, or the swap proof's** (design 2.6). `swimcoach-test`'s 1.0 board object MAY
  still hold state from 1.0's earlier runs. 2.0 uses its own object, so the 41 cases see none of it.
- **But 1.0's board object sets a daily alarm**, so in the minutes 2.0 is deployed it could wake under 2.0's class,
  as every object of the `Board` class does while 2.0 is deployed. What 2.0's class would then do to it is a
  question for turn 8 (the architect, 2026-12-18). This run keeps that window short.

## The next check against the live record

**The next deploy to `swimcoach-test` MUST check `env.test` against the live version record first** (design 4.2),
as step 3 does. Turn 5's (#0139) is expected to be that deploy, and its step T3 is that check. Since step 7 puts 1.0
back, the record it reads is 1.0's at `%BEFORE%`, and **step 3's table applies as it stands**, with no difference
expected from turn 4's run: `SWIMCOACH_TEST_CLOCK` MUST read `on`, as T3 says. Any other difference is drift: stop,
and tell the architect.

## Putting 1.0 back

**Only `swimcoach-test` is involved, so nothing here is urgent enough to improvise.** It serves both runs. `RUN` is the
run's card number, set in step 0 or T0: `0137` or `0139`. cmd expands `%RUN%` before Wrangler runs, so the message
Wrangler gets holds no `%`.

**First, find the version that was live before step 4 or T4.** It is in the keeper's own output, and this document
does not name it:

- **In the same window**, it is `%BEFORE%`, set in step 2 or T2. Check with `echo Before: %BEFORE% Run: %RUN%`.
- **Otherwise, it is in `%REC%\2-status.txt`**, written by step 2 or T2 before anything changed: the one version shown
  there at 100%. Run `type "%REC%\2-status.txt"`, then `set "BEFORE=<that version ID>"`, and set `RUN` again as step
  0 or T0 does.
- **If `2-status.txt` is lost**, run `%WR% deployments list --name swimcoach-test`. This run's deployment carries the
  message of its step 4 or T4: `localswim 0137: 2.0 at a real address` or `localswim 0139: the finished page`. The
  deployment just before it carries the previous run's rollback message, and the version that deployment has at 100%
  is `BEFORE`, 1.0's. Before turn 4's run that message is the swap proof's, `swap proof 0119: back to 1.0`; before
  turn 5's it is turn 4's run 3, `localswim 0137: back to 1.0`. `versions list` MUST NOT be used for this: it shows
  each version's upload message, so a rollback's message is not there, and the version listed before this run's is
  not 1.0's. If `deployments list` does not show both messages, stop and ask the architect. **MUST NOT guess.**

Then take these steps in order, and stop at the first after which `deployments status` shows `%BEFORE%` alone at 100%:

1. Roll back to the version step 2 or T2 recorded. **`%BEFORE%` and `%RUN%` MUST be set**: a rollback with no version
   rolls back one version, which is not necessarily 1.0's. If `echo` prints `Before: %BEFORE%` or `Run: %RUN%`, that
   one is not set: set it again as the list above says before going on.

```bat
echo Before: %BEFORE% Run: %RUN%
%WR% rollback %BEFORE% --name swimcoach-test --message "localswim %RUN%: back to 1.0" --yes --durable-objects-code-update-mode immediate > "%REC%\8-rollback.txt" 2>&1
echo wrangler exit %ERRORLEVEL%
type "%REC%\8-rollback.txt"
%WR% deployments status --name swimcoach-test > "%REC%\8-status.txt" 2>&1
type "%REC%\8-status.txt"
```

   It has worked when `8-status.txt` shows `%BEFORE%` alone at 100%, with the message `localswim 0137: back to 1.0`
   or `localswim 0139: back to 1.0`, the run's own.

2. If that fails, run the rollback above once more.
3. If it fails again, deploy the version directly:

```bat
%WR% versions deploy %BEFORE%@100 --name swimcoach-test --message "localswim %RUN%: back to 1.0" --yes > "%REC%\8-versions-deploy.txt" 2>&1
type "%REC%\8-versions-deploy.txt"
%WR% deployments status --name swimcoach-test
```

4. If Cloudflare refuses that too, stop. Change nothing more, and send the architect every output at once.
   **MUST NOT deploy anything from 1.0's checkout to fix it:** on `swimcoach-test` that would be a one-way upgrade
   (the swap proof's runbook). Production is not involved, so `swimcoach-test` can wait for Terry.

**Then check that 1.0 alone answers.** Run step 2's probe, the `node -e` line alone, once more. Expected: the same
line as in step 2, `State: 404; with the test clock header: 404`. Report each line with its time.

- **Any other line means 2.0 still answers some or all requests.** It is retried: wait 30 seconds as step 5 does, and
  run the probe again, up to 10 times, 5 minutes in all. Every one of these lines is retried:

  | The line reads | Which version answered |
  | --- | --- |
  | `200` and `404` | A mixed pair: 2.0 the plain request, 1.0 the other |
  | `404` and `400` | A mixed pair: 1.0 the plain request, 2.0 the other with its test clock off (turn 4's run) |
  | `404` and `200` | A mixed pair: 1.0 the plain request, 2.0 the other with its test clock on (turn 5's run) |
  | `200` and `400`, or `200` and `200` | 2.0 alone, in turn 4's run or turn 5's |
  | A `500` in either place | 2.0's Worker reaching a board object that runs 1.0's class again, as in step 5; check `tail.txt` |
  | A `302`, `401` or `403` in either place | Access refused the token: report it with the rest |

- **If the tenth try still does not read `404` and `404`, stop retrying, and check what Cloudflare deploys:**

```bat
%WR% deployments status --name swimcoach-test > "%REC%\8-status-after-probe.txt" 2>&1
type "%REC%\8-status-after-probe.txt"
```

  - **If it shows `%BEFORE%` alone at 100%**, Cloudflare has put 1.0 back and 2.0 still answers. Change nothing more:
    no rollback, no deploy. Keep the log of step 3a or T3a running, and tell the architect at once, with every probe
    line and its time, `8-status.txt` and `8-status-after-probe.txt`. The architect decides what follows.
  - **If it does not**, the rollback did not hold. Take the next of the numbered steps above, after the last one
    taken, and then run the probe again, up to 10 times, as this list says. If step 4 is the next, stop there, as it
    says.

The swap proof showed a rollback across another Worker's deploy is allowed, and that 1.0's board came back as it was
after the swap proof's stand-in. Whether it does after 2.0's class has run is the open question of
[What is left](#what-is-left-on-swimcoach-test-afterwards).

## Turn 5's run: the finished page

**Written 2026-12-18 for localswim #0139 (T05-S02, The look).** It puts the finished page on `swimcoach-test`, behind
the real Cloudflare Access, runs the whole browser suite there, 225 of 225, and puts 1.0 back, pass or fail. The
keeper runs it in cmd on Windows, as turn 4's run, and the architect relays it and the results. Production MUST NOT be
touched. [The rules of every run](#the-rules-of-every-run) bind it, and its steps are turn 4's, numbered with a `T`,
except where this section says otherwise.

### What it proves

- **2.0's Worker serves the finished page at `swimcoach-test`'s address**, through the real Access, with the
  service token of `cli-test.json`, and the page passes every case of the browser suite there.
- **What it does not prove:** the board's API through the page. The browser suite answers the page's state polls
  itself (`acceptance/ui/harness.ts`), so it writes nothing and reads no board, at any address. The API suite proved
  the API at this address in turn 4's run 3.

### How the browser suite reaches a page behind Access

`node acceptance\ui\run.ts --config <file>` reads the same file the API suite reads, `cli-test.json`, with the same
reader (`acceptance/api/config.ts`). It loads the page from the file's `url`, and sends the service token on every
request the browser makes, as the `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers, so Access lets the
page, its scripts, its style sheets and its typeface through. It never prints the file.

**The keeper needs nothing new for it.** 1.0's qualification ran this suite on Windows, against the same Worker, with
the same file from `%USERPROFILE%\.secrets\swimcoach`, on 2026-11-14: `node acceptance/ui/run.ts --config
<cli-test.json>`, 116 of 116 then (1.0's `docs/qualification/README.md`, section 7, and `provenance.md`, section 3). It needs WebKit for the suite's Playwright, which step T1
installs into the keeper's own Playwright folder if it is not there yet. That MAY download it once, from Playwright's
own site.

### How it differs from turn 4's run

| What | Turn 4's run (#0137) | Turn 5's run (#0139) |
| --- | --- | --- |
| `RUN`, the clone and the records | `0137`, `swimcoach-2-0137` | `0139`, `swimcoach-2-0139` |
| The deploy's `SWIMCOACH_TEST_CLOCK` | `--var SWIMCOACH_TEST_CLOCK:off`, a one-off | **No `--var`**: `on`, as `wrangler.jsonc`'s `env.test` says |
| The record's `SWIMCOACH_TEST_CLOCK` in step 3's table | `on`, or report it and go on | **`on`, or stop**: anything else is drift |
| Step 5's expected probe | `State: 200; with the test clock header: 400` | `State: 200; with the test clock header: 200` |
| Step 6's suite | The API suite's clock-free tier, 41 cases | The whole browser suite, 225 cases |
| The deploy's message | `localswim 0137: 2.0 at a real address` | `localswim 0139: the finished page` |

**The browser suite needs no test clock**: it never calls the API. So this run deploys `env.test` exactly as the file
stands, as [Why the test clock is off for this run](#why-the-test-clock-is-off-for-this-run) says every later deploy
SHOULD. The live record then differs from `env.test` in nothing while 2.0 is deployed.

### T0. Get ready

The architect gives the commit to check out: the head of #0139's pull request, or its merge commit on `main`, as the
architect says. The architect also confirms that no suite is pointed at `swimcoach-test`.

```bat
set "RUN=0139"
set "COMMIT=<the commit the architect gives>"
set "CLONE=%TEMP%\swimcoach-2-0139"
set "REC=%TEMP%\swimcoach-2-0139-records"
set "CFG=%USERPROFILE%\.secrets\swimcoach\cli-test.json"
set "WRANGLER_HIDE_BANNER=true"
git clone -c core.autocrlf=false https://github.com/SixbucksSolutions/swimcoach-2.git "%CLONE%"
git -C "%CLONE%" checkout --detach %COMMIT%
git -C "%CLONE%" rev-parse HEAD
mkdir "%REC%"
cd /d "%CLONE%"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Projects\swimcoach\scripts\wrangler.ps1"
node --version
```

- **Every `%WR%` line from here on MUST run in `%CLONE%`.** If the window changes folder, run `cd /d "%CLONE%"` again
  first.
- `rev-parse` MUST print `%COMMIT%` in full, and `node --version` MUST print `v26.` and more. If not, stop and report
  it.
- **If `checkout` says the commit is not there**, the pull request's branch has been deleted since: stop, and ask the
  architect for the merge commit.

### T1. Install, build the page, and WebKit

```bat
npm ci
npm ci --prefix acceptance
npx --prefix acceptance playwright install webkit
npm run build
%WR% --version
```

- **Typed into cmd, these lines work as written. Run from a batch file, each `npm` and `npx` line MUST start with
  `call`** (`call npm ci`, `call npx --prefix acceptance playwright install webkit`): both are `.cmd` files, and a
  batch file that runs one without `call` ends when it ends. The keeper's script needed it in run 1. Any later step's
  `npm` or `npx` line, run from a batch file, needs it too.
- Both installs MUST end without an error. **The WebKit install MUST end without an error**, and MAY print nothing if
  the laptop has this Playwright's WebKit already. It installs only into the keeper's own Playwright folder, and
  changes nothing on `swimcoach-test`. `--with-deps` is for Linux, and is not given.
- `npm run build` MUST end with `Built the page in` and the clone's `dist\page` folder.
- **`%WR% --version` MUST print `4.176.0`**, as in step 1. If it prints anything else, stop and report it. Nothing
  has changed.

### T2. Record what `swimcoach-test` runs now

Nothing in steps T0 to T3 changes anything.

```bat
%WR% deployments status --name swimcoach-test > "%REC%\2-status.txt" 2>&1
type "%REC%\2-status.txt"
```

- **Exactly one version MUST be at 100%.** If two are, a gradual deployment is under way: stop and report it.
- Set `BEFORE` to that version's ID, by hand from the output, as step 2 does. Turn 4's run 3 left 1.0 there, with the
  message `localswim 0137: back to 1.0`; if `2-status.txt` shows another message, report it, and go on only if the
  architect says so.

```bat
set "BEFORE=<the version ID at 100%>"
%WR% versions view %BEFORE% --name swimcoach-test --json > "%REC%\2-live-version.json" 2> "%REC%\2-live-version.err"
type "%REC%\2-live-version.json"
type "%REC%\2-live-version.err"
node -e "<the probe of step 5, as written there>"
```

Type the probe in full: it is the one-line `node -e` command of step 5, the same for both runs. Expected here, as in
turn 4's run 3: `Host is swimcoach-test: true`, and `State: 404; with the test clock header: 404`. If the first line
says `false`, stop and report it. A `302`, `401` or `403` means Access did not let the token through: stop and report
it. **Run this block once**; a later step that says to run T2's probe runs the `node -e` line alone.

### T3. Check `env.test` against the live version record

**Step 3's table applies, row for row, with one change:** the `SWIMCOACH_TEST_CLOCK` row MUST show a text binding,
`on`, and anything else is a stop, because this run deploys the file's value and the record MUST already match it
([The next check against the live record](#the-next-check-against-the-live-record)). **A `Stop` here changes
nothing.**

Then the dry run, which has no `--var`:

```bat
%WR% deploy --config "%CLONE%\wrangler.jsonc" --env test --name swimcoach-test --dry-run > "%REC%\3-dry-run.txt" 2>&1
type "%REC%\3-dry-run.txt"
findstr /c:"no live" "%REC%\3-dry-run.txt"
node -e "const fs=process.getBuiltinModule('fs');const w=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/^\s*\/\/.*$/gm,''));const t=w.env.test.vars.ACCESS_AUD,p=w.vars.ACCESS_AUD;const m=/env\.ACCESS_AUD \(\x22([0-9a-f]+)/.exec(fs.readFileSync(process.argv[1],'utf8'));console.log('ACCESS_AUD deployed: '+(!m?'not shown':t.startsWith(m[1])&&!p.startsWith(m[1])?'env.test':p.startsWith(m[1])?'top level, which is production':'neither'))" "%REC%\3-dry-run.txt"
```

- **The last line MUST print `ACCESS_AUD deployed: env.test`**, as in step 3. **Any other answer is a stop: nothing
  has been deployed.** `top level, which is production` means `--env test` was lost on the way.
- The dry run MUST read the assets from the clone's `dist\page`, MUST list `env.BOARD (Board)` as a Durable Object,
  `env.ASSETS`, `env.ACCESS_TEAM_DOMAIN`, `env.ACCESS_AUD` and `env.SWIMCOACH_TEST_CLOCK`, and MUST end with
  `--dry-run: exiting now.`
- **`env.SWIMCOACH_TEST_CLOCK` MUST show `("on")`**, the file's value, as turn 4 saw the same dry run without the
  flag on 2026-12-18. Anything else is a stop.
- **`findstr` MUST print nothing**, as in step 3.

### T3a. Watch the Worker's log, in a second window

After T3 has passed, and just before T4, open a second cmd window and start the log, as step 3a says. Leave it running
until T7 has put 1.0 back:

```bat
set "CLONE=%TEMP%\swimcoach-2-0139"
set "REC=%TEMP%\swimcoach-2-0139-records"
set "WRANGLER_HIDE_BANNER=true"
cd /d "%CLONE%"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Projects\swimcoach\scripts\wrangler.ps1"
%WR% tail swimcoach-test --format pretty >> "%REC%\tail.txt" 2>&1
```

Every point of step 3a binds it: if the tail ends by itself, run it again at once; end it with Ctrl+C and `Y`; and
remove every address and identifier before sending any of it.

### T4. Deploy 2.0 to `swimcoach-test`

```bat
%WR% deploy --config "%CLONE%\wrangler.jsonc" --env test --name swimcoach-test --message "localswim 0139: the finished page" --durable-objects-code-update-mode immediate > "%REC%\4-deploy.txt" 2>&1
echo wrangler exit %ERRORLEVEL%
type "%REC%\4-deploy.txt"
node -e "const fs=process.getBuiltinModule('fs');const w=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/^\s*\/\/.*$/gm,''));const t=w.env.test.vars.ACCESS_AUD,p=w.vars.ACCESS_AUD;const m=/env\.ACCESS_AUD \(\x22([0-9a-f]+)/.exec(fs.readFileSync(process.argv[1],'utf8'));console.log('ACCESS_AUD deployed: '+(!m?'not shown':t.startsWith(m[1])&&!p.startsWith(m[1])?'env.test':p.startsWith(m[1])?'top level, which is production':'neither'))" "%REC%\4-deploy.txt"
%WR% deployments status --name swimcoach-test > "%REC%\4-status.txt" 2>&1
type "%REC%\4-status.txt"
```

- **Check these first, before anything else:** the deploy's output MUST say `Uploaded swimcoach-test`, name no other
  Worker, and the check MUST print `ACCESS_AUD deployed: env.test`. If either fails, go to
  [Putting 1.0 back](#putting-10-back) at once, and report it as the first thing. If the output names `swimcoach`
  alone, production was deployed: stop, change nothing more, and tell the architect at once.
- Then: `wrangler exit 0`, and in `4-status.txt` one version at 100% that is not `%BEFORE%`, whose message is
  `localswim 0139: the finished page` in full. A message cut at its first space means the wrapper split a quoted
  argument: report it with the rest.
- If the deploy fails and `4-status.txt` shows `%BEFORE%` alone at 100%, nothing changed: report the output and stop.
  If any other version is at 100%, go to [Putting 1.0 back](#putting-10-back).

Set `AFTER` to the new version's ID, and read its record:

```bat
set "AFTER=<the new version ID at 100%>"
%WR% versions view %AFTER% --name swimcoach-test --json > "%REC%\4-new-version.json" 2> "%REC%\4-new-version.err"
type "%REC%\4-new-version.json"
```

- Expected: `script_runtime.exports` unchanged from T3, the same `BOARD`, `ASSETS`, `ACCESS_TEAM_DOMAIN` and
  `ACCESS_AUD` bindings, `SWIMCOACH_TEST_CLOCK` `on`, and `compatibility_date` `2026-12-16`: `env.test` exactly.
  Anything else is a failure: go to [Putting 1.0 back](#putting-10-back).

### T5. Check that 2.0 answers

Run step 5's probe, the one-line `node -e` command there, as it is written. Expected:

```text
Host is swimcoach-test: true
State: 200; with the test clock header: 200
```

- **Any other line is retried, as step 5 retries:** wait 30 seconds with `powershell -NoProfile -Command Start-Sleep
  30`, and run the probe again, up to 10 times, 5 minutes in all. A `404` in either place is 1.0 still answering
  that request, so `200` and `404`, and `404` and `200`, are mixed pairs. A `500` is retried as step 5 says, and
  reported.
- **Report every probe line with the time it ran**, in `h:mmam` form.
- **If it is still not `State: 200; with the test clock header: 200` after 5 minutes, that is a failure:** keep the
  log of T3a running, and go to [Putting 1.0 back](#putting-10-back).
- `with the test clock header: 400` means the switch is off, which T4's record would have shown: go to
  [Putting 1.0 back](#putting-10-back), and report it.
- A `302`, `401` or `403` means Access, or 2.0's check of its assertion, refused the token: keep the output, go to
  [Putting 1.0 back](#putting-10-back), and report it.

### T6. Run the browser suite

**Nothing else heavy SHOULD run on the laptop while the suite runs**, and it SHOULD be on its charger: the motion
cases measure frames, and fail when the processors are busy (2.0's plan, section 6). It takes about 5 minutes; on
the host that built this page it took 4 minutes 31 seconds.

```bat
node acceptance\ui\run.ts --config "%CFG%" > "%REC%\6-ui.txt" 2>&1
echo suite exit %ERRORLEVEL%
type "%REC%\6-ui.txt"
```

**A pass is `suite exit 0`**, and the output is a first line `▶ swimcoach UI acceptance (webkit, <host>)`, where
`<host>` is `swimcoach-test`'s address, then 225 lines that start with two spaces, `✔` and one or more ledger IDs
such as `UX-207`, then these, where the times are this run's:

```text
✔ swimcoach UI acceptance (webkit, <host>) (<ms>ms)
ℹ tests 225
ℹ suites 1
ℹ pass 225
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms <ms>
```

- **The first and the closing line name `swimcoach-test`'s address**, which is not sent: write `<removed>` in its
  place, as [The rules of every run](#the-rules-of-every-run) say.
- **The suite writes nothing to the Worker.** It loads the page and its files, and answers the page's state polls
  itself, so it needs no cleanup.
- **If any case fails, MUST NOT run it again to get a pass.** Keep `6-ui.txt`, with each failure's message and stack,
  and go on to T7. A failure's message names the case and what it measured.

### T7. Put 1.0 back, pass or fail

**Whatever T6 showed, put 1.0 back now** by [Putting 1.0 back](#putting-10-back), in the first window, with `RUN`
`0139`. Then run T2's probe, the `node -e` line alone, as it says, until it reads `State: 404; with the test clock
header: 404`, retrying mixed pairs and, after 10 tries, doing what it says. If 1.0 has already been put back because
an earlier step failed, that is this step. Then end the log of T3a with Ctrl+C.

- 2.0 MUST NOT stay on `swimcoach-test` after the run, for the reasons of step 7
  ([What is left](#what-is-left-on-swimcoach-test-afterwards)).
- Expected: `8-status.txt` shows `%BEFORE%` alone at 100%, with the message `localswim 0139: back to 1.0`.

### T8. Report

Send the architect, as text, with every address and version ID removed, what step 8 lists, with the T steps' files
in place of the numbered ones: `%COMMIT%`, Wrangler's version and Node's; the whole of `2-live-version.json`,
`2-live-version.err` and `4-new-version.json`, and the rows of T3's table as checked; the probe's lines from T2, T5
and T7, each with its time; the whole of `3-dry-run.txt`, `4-deploy.txt`, `2-status.txt`, `4-status.txt` and
`6-ui.txt`, and the `wrangler exit` and `suite exit` lines; what step 8 asks of `tail.txt`, and how many entries it
holds in all; T7's rollback, as step 8 asks of step 7's; the output of the WebKit install in T1; and any step that did
not do what this document expects, and what was done about it.

**Keep the clone and `%REC%` until the architect has the results and says the run is done**, as step 8 says.

## The keeper's run

### Run 1: failed at step 5, and 1.0 put back

At commit `51d9b33`, on 2026-12-18, from 9:30am to 9:38am EST, as the architect relayed it:

- **Steps 0 to 4 passed as written.** The check of step 3 and step 4 printed `ACCESS_AUD deployed: env.test` both
  times, the deploy's output said `Uploaded swimcoach-test`, its status carried the whole message, and the new
  version's record showed `SWIMCOACH_TEST_CLOCK` `off` and `compatibility_date` `2026-12-16`.
- **Step 5 failed:** `State: 500; with the test clock header: 400`. So Access, 2.0's check of its assertion, the
  route and the test clock switch all answered as they should, and the failure was in reading the board.
- **The Worker's log** held one error from 2.0, from the `GET` of the state 19 seconds after the deploy (9:36:46am),
  `500` in 371 ms: `The request failed unexpectedly.`, with only this stack and no error class or message:
  `at async Object.state` / `at async pipeline` / `at async handleRequest`. The throw came out of the Worker's call
  into the board's Durable Object. The log cannot tell an object still running 1.0's code from a fault in 2.0's.
- **1.0 was put back** by [Putting 1.0 back](#putting-10-back), and step 2's probe then read as it did before the
  deploy. Step 6 did not run.

### Run 2: failed at step 5, and the log showed why

At commit `89d7dff`, on 2026-12-18, as the architect relayed it. Steps 0 to 4 passed as in run 1, and the deploy ran
from 9:47:05am to 9:47:15am. The log of step 3a held these errors from 2.0, the probe's tries among them:

| Time | The Worker's log |
| --- | --- |
| 9:47:33am | `The request failed unexpectedly. TypeError: The RPC receiver does not implement the method "state".` |
| Nine tries, 9:48:03am to 9:52:07am | `The request failed unexpectedly. Error: no such column: needs_me at offset 135: SQLITE_ERROR` |

- **The first error, the only one from the old class:** 18 seconds after the deploy, the object still ran 1.0's
  class, which has no `state` method. 1.0's class made its own tables in 2.0's object, `swimcoach-2.0-board`, in
  run 2's first seconds or already in run 1: the log cannot tell which.
- **The other nine:** by 48 seconds after the deploy the object ran 2.0's class. Its store's `CREATE TABLE IF NOT
  EXISTS` kept the tables the old class had made under the same plain names, and 2.0's queries failed on their
  columns.
- **1.0 was put back** by [Putting 1.0 back](#putting-10-back), and step 6 did not run.
- **The fix is in this pull request:** the store's tables and indexes are named `sc2_`, and its tests, over
  `node:sqlite` and in a Durable Object under workerd, plant tables named as the old ones, with other columns and a
  row each, and show the store works beside them and leaves them as they were.

### Run 3: passed, and 1.0 put back

At commit `6f9df293a96e5d45c3c056c82361910d72c0f610`, on 2026-12-18, from 10:08am to 10:16am EST, with Wrangler
4.176.0 and Node v26.13.0, as the keeper reported it through the architect with every identifier removed.

| Step | Time | What it showed |
| --- | --- | --- |
| 0 to 3 | From 10:08am | As in runs 1 and 2. The check printed `ACCESS_AUD deployed: env.test` |
| 3a | 10:09am | The tail connected |
| 4 | 10:11:42am to 10:11:53am | `wrangler exit 0`. One new version at 100%, with the whole message. Its record: `SWIMCOACH_TEST_CLOCK` `off`, `compatibility_date` `2026-12-16` |
| 5 | 10:11:56am | `State: 200; with the test clock header: 404`: a mixed pair, the plain request reaching 2.0 and the other still 1.0 |
| 5 | 10:12:18am | `State: 200; with the test clock header: 400`: passed |
| 6 | 10:14:38am | `suite exit 0`, about 34.4 seconds: `ℹ tests 41`, `ℹ pass 41`, `ℹ fail 0` |
| 7 | 10:15:20am | The rollback: `wrangler exit 0`, `deployed to 100% of traffic`, the message `localswim 0137: back to 1.0`, and 1.0's version alone at 100% |
| 7 | 10:15:28am | `State: 200; with the test clock header: 404`: a mixed pair again, 2.0 still answering the plain request as 1.0 took over |
| 7 | 10:15:46am, 10:15:57am, 10:16:08am | `State: 404; with the test clock header: 404` each time, as in step 2 |

- **The Worker's log:** 91 entries, with no error, no exception and no `does not implement the method`. They were
  the probe's and the suite's requests: `GET` of the state with `Board.state` `Ok`, the first at 10:11:55am, and the
  suite's reports and stops with `Board.stop` `Ok`, the last at 10:14:39am.
- **No `500` at all this run.** The two versions overlapped for a few seconds after the deploy and after the rollback,
  shown by the mixed pairs, and each request was answered whole by one or the other.
- **Where the run differed from this document:**
  - The document's rule retried only a first status of `404` or `500`. So the keeper retried the mixed pair once by
    hand, after 15 seconds. Step 5 now retries a mixed pair too, and step 7's probe after the rollback retries until
    it reads `404` and `404`.
  - The keeper's own script found the document's code blocks by number, and the new block of step 3a shifted them. It
    ran each step's exact text.
  - For step 7's probe, the keeper ran step 2's whole block again, which rewrote `2-live-version.json` with 1.0's
    record. Step 2 now says to run that block once, and later steps say to run its `node -e` line alone.

### Turn 5's run 1: 224 of 225, and 1.0 put back

At the merge commit `88a537c`, on 2026-12-18, from 12:49pm to 1:08pm EST, with Wrangler 4.176.0 and Node v26.13.0,
on Windows, as the keeper reported it through the architect with every identifier removed.

| Step | What it showed |
| --- | --- |
| T0 to T4 | As written. The page deployed to `swimcoach-test` only |
| T5 | `State: 200; with the test clock header: 200` on the first try |
| T6 | `suite exit 1`: 224 of 225, `duration_ms` 603866, about 10 minutes. The one failure is below. It was not run again |
| T7 | 1.0 put back, and `State: 404; with the test clock header: 404` on the first try |
| `tail.txt` | 595 entries, no error and no exception: `GET`s of the page's files, none to `/api/`, since the suite answers the page's polls itself |

- **Production was not touched.**
- **The keeper ran each block as a batch script**, and added `call` before each `npm` and `npx` line. T1 now says
  so.

**The failure:** `UX-154 SIGN IN: Access answers 403; one reload, then the red box, grayed displays, a tap to
reload`, after 789 ms, with `Error: The page did not reveal itself within 6 s of page time.`, thrown by `openPage` in
`acceptance/ui/harness.ts`, from the case's `ctx.open()` in `acceptance/ui/cases/overview-health.ts`.

**The cause is the harness at a real address, not 2.0's page,** by the #0139 dev lead on 2026-12-18:

- **What happens:** the case answers the page's first poll with `403`. The page then reloads itself once, as UX-154
  asks, before it has revealed itself, so the first document never drops its `loading` class. `openPage` loads `/` and
  then moves the paused page clock on in 60 steps of 100 ms, looking for the reveal between steps, and gives up after 6
  s of page time. Those steps take real milliseconds. The new document has to come over the network, and through Access
  that takes longer than the 60 steps do, so the steps run out first. On this host's local server the reload lands at
  once, and the case passes.
- **The proof:** a proxy that held every response of the page's server for a set time, with the polls still
  answered by the suite, and the three UX-154 sign-in cases run through it:

  | Each response held | 2.0's page at `88a537c` | 1.0's page, run by its `tools/local-service` |
  | --- | --- | --- |
  | 0 ms | All pass | All pass |
  | 40 ms | 403 fails, 401 passes: the keeper's result | One run all pass; another, 401 fails |
  | 100 ms | 401 and 403 fail, with the keeper's error | 401 and 403 fail, with the same error |
  | 300 ms | 401 and 403 fail | 401 and 403 fail |

  The redirect case passed in every row. 1.0's page fails the same cases in the same way, so the fault is in how the
  harness opens a page that reloads before revealing, at any address slower than this host. A suite that is wrong goes
  on Terry's list; neither the case nor the harness is changed.
- **Why 2.0 sits nearer the edge:** a load of 2.0's page makes about 43 requests, and 1.0's about 20 (515 in 12
  loads, and 203 in 10, through the same proxy). 2.0's page is not bundled (`docs/design.md` 4.3): it loads one module
  per source file, through chains of imports, so its reload takes more round trips. That is 2.0's design, and no
  contract, ledger row or case asks for fewer requests.
- **What a rerun shows:** the result depends on the network's latency at the time, so a rerun MAY pass or fail this
  case, and the 401 case with it. The architect decided on 2026-12-18 that none is run: the result would depend on the
  latency of the moment. The harness's step budget is on Terry's list, 1.0's `docs/planning/2.0-questions.md` item 26.

## Fewer round trips

**Measured 2026-12-18 by the T06-S02 dev lead (localswim #0146), from 1:45pm to 2:15pm EST, on this host**, with Node
v26.15.1 and Playwright 1.65.1's WebKit, at main `d335e32` (before) and this card's build (after). The build now writes
a `<link rel="modulepreload">` for each of the 33 modules the page loads, each asked for by its version,
`?v=<hash of its bytes>`, and the two empty style sheets are gone (`docs/design.md` 4.3). The typeface is asked for
as before.

### How it was measured

- **The proxy:** a scratch server on 127.0.0.1 that served a built page folder and held every response for a set
  time: 0, 40, 100 or 300 ms. It sent the Worker's `Cache-Control: public, max-age=0, must-revalidate` and an
  `ETag`, and counted the requests it answered. It ran over HTTP/1.1, as
  [Turn 5's run 1](#turn-5s-run-1-224-of-225-and-10-put-back)'s proxy did, and over HTTP/2 with a self-signed
  certificate, as Cloudflare serves the page. Over HTTP/1.1 a browser opens at most six connections to one host, so
  a load of 41 files takes at least seven round trips whatever the page asks for first. Over HTTP/2 they share one
  connection.
- **The load:** WebKit, as a phone, opened `/`, with the state poll answered by the script with the schema's
  `afternoon` example, as the suite answers it. Then it reloaded ten times. Each load's time runs from the start of
  the navigation to the page's reveal, when `<html>` drops its `loading` class, which waits for the DOM, the first poll
  and the typeface (UX-247). The tables give the median.
- **The sign-in cases:** the suite's three UX-154 sign-in cases, unchanged, through the HTTP/1.1 proxy at each delay,
  three times each, with `--config` naming the proxy and `--cases` a scratch module that picks those three out of
  `acceptance/ui/cases/index.ts`. Neither the suite nor the harness was changed.

### What a reload costs

**After, a reload is one of two kinds.** In 7 of every 10 reloads WebKit ran the modules it already held from the last
load without asking for them, so the proxy saw 8 requests: `index.html`, the five style sheets, the manifest and the
typeface. In the other 3 it asked for all 41 files. Before, every reload asked for all 43.

| Each response held | HTTP/1.1 before: 43 requests | HTTP/1.1 after: 41 requests | HTTP/1.1 after: 8 requests | HTTP/2 before: 43 requests | HTTP/2 after: 41 requests | HTTP/2 after: 8 requests |
| --- | --- | --- | --- | --- | --- | --- |
| 0 ms | 76 ms | 112 ms | 92 ms | 80 ms | 116 ms | 106 ms |
| 40 ms | 436 ms | 406 ms | 205 ms | 263 ms | 198 ms | 202 ms |
| 100 ms | 964 ms | 895 ms | 381 ms | 562 ms | 380 ms | 378 ms |
| 300 ms | 2774 ms | 2507 ms | 998 ms | 1572 ms | 992 ms | 969 ms |

The first load of a new browser, which asks for every file:

| Each response held | HTTP/1.1 before | HTTP/1.1 after | HTTP/2 before | HTTP/2 after |
| --- | --- | --- | --- | --- |
| 0 ms | 107 ms | 164 ms | 147 ms | 187 ms |
| 40 ms | 493 ms | 447 ms | 321 ms | 252 ms |
| 100 ms | 993 ms | 904 ms | 603 ms | 430 ms |
| 300 ms | 2799 ms | 2501 ms | 1627 ms | 1065 ms |

- **Over HTTP/2, as Cloudflare serves the page, a reload takes about 3.3 response times instead of about 5.2:** 992 ms
  instead of 1572 ms at 300 ms. `index.html`, then every module and style sheet at once, then the typeface, which
  the frame asks for once the modules have run. Before, each level of the import chain, six deep, cost one more.
- **Over HTTP/1.1, a reload that asks for every file gains about 10%**, because the six connections, not the import
  chain, set its pace. One that reuses the modules takes about 3.3 response times, as over HTTP/2.
- **The 0 ms row is noise, not a cost:** the "after" runs came while the host ran other sessions' work, and a
  millisecond-scale load moves with that.

### Why every preloaded module carries its version, and the typeface is not preloaded

**Preloaded under its plain path, a module broke UX-268.** In a first try, the build preloaded each module and the
typeface under its plain path. A scratch check then released a change: it rewrote `main.js` and `kit/words.js` before each of
six reloads, as a release does. Before, every reload asked for all 33 modules and ran the new ones. With plain
preloads, 4 of 6 reloads asked for no module and ran the last release's `main.js`, with or without an `ETag`. UX-268
says a load after a release gets that release's files.

**With versions, every reload ran the new files.** Each release changed those two files' versions in `index.html`,
which WebKit asks for on every load, so each reload asked for the two changed modules and reused only modules whose
bytes had not changed. The Worker routes by the path alone, so `?v=` changes no route: through the local service,
`/js/page/main.js` and `/js/page/main.js?v=<its version>` are the same file, and `/index.html`, `/fonts/nope.woff2`,
`/css/awake.css` and `/css/motion.css` answer `404 not_found`.

| Reload after a release | Before | Plain preloads | Preloads by version |
| --- | --- | --- | --- |
| Modules asked for | 33 each time | 0 in 4 of 6, 33 in 2 of 6 | 2 in 4 of 6, 33 in 2 of 6 |
| The new `main.js` and `words.js` ran | 6 of 6 | 2 of 6 | 6 of 6 |
| The typeface asked for | 6 of 6 | 2 of 6 | 6 of 6 |

**A second try preloaded the typeface too, by its version, and the browser suite failed UX-107** ("If the font is not
ready within 3 s, the page reveals anyway"), 224 of 225. The case holds every font request whose path ends in
`.woff2`, and `?v=` escaped it, so the font arrived and the page revealed at once. Under its plain path a preload
would be reused as a module was, against UX-268, and a new versioned path would turn a `404` into a `200`. So the
typeface is not preloaded: the frame's sheet asks for it by its plain path, on every load, as before. That preload
had taken a reload that reuses the modules over HTTP/2 to about 2.2 response times, 655 ms at 300 ms; without it, 969
ms.

### The UX-154 sign-in cases

Passes of the 401 and the 403 case, out of 6: two cases, three runs each.

| Each response held | Before | After |
| --- | --- | --- |
| 0 ms | 6 | 6 |
| 40 ms | 3 | 5 |
| 100 ms | 1 | 0 |
| 300 ms | 0 | 0 |

The redirect case passed in every run, before and after.

- **What it shows: no change that six trials a cell can tell from noise.** 3 against 5 at 40 ms and 1 against 0 at
  100 ms are both within it: Fisher's exact test gives p = 0.55 and p = 1.0. The 40 ms row is not an improvement.
  The case opens a new browser context, so its reload asks for every file, over HTTP/1.1 here, where the six
  connections, not the import chain, set the pace. With 100 ms or 300 ms held on each response the 401 and 403 cases
  fail, before and after, as 1.0's page does ([Turn 5's run 1](#turn-5s-run-1-224-of-225-and-10-put-back)). The
  cause is still the harness's step budget, 1.0's `docs/planning/2.0-questions.md` item 26, and the case MAY pass or
  fail at a real address.
