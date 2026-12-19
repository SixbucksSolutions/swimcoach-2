# The swap, in production

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-18 by the T10-S01 dev lead (localswim #0142), for swimcoach's keeper on Terry's laptop.** It
> deploys 2.0 over production's Worker `swimcoach`, carries each card's last report across in two hops, checks what
> Terry and the agents use, and puts 1.0 back if anything fails (2.0's plan, section 4 and turn 10). The keeper runs
> it in cmd on Windows, in one sitting. The architect relays it and the results. It is built from
> [`real-address.md`](real-address.md)'s steps, which ran three times on `swimcoach-test`, and from what
> [`swap.md`](swap.md) says turn 8's swap MUST carry (turn 8 there is this turn).

## What the sitting does

| Step | What | Changes production |
| --- | --- | --- |
| [0](#0-get-ready) to [1](#1-install-and-build-the-page) | Clone 2.0 at the commit the architect gives, install, build | No |
| [2](#2-10s-repository-stops-deploying) | 1.0's repository stops deploying | No |
| [3](#3-record-what-production-runs-now) | Record the version production runs, and its record | No |
| [4](#4-check-wranglerjsonc-against-the-live-record) | Compare the whole of `wrangler.jsonc` with that record, and dry-run the deploy | No |
| [5](#5-the-log-and-a-short-gap) | The log running, and what the gap between the hops costs | No |
| [6](#6-hop-1-production-10-to-the-laptop) | Hop 1: production 1.0's board to a local service on the laptop | No |
| [7](#7-what-reached-10-after-hop-1) | What reached 1.0 after hop 1 | No |
| [8](#8-deploy-20) | Deploy 2.0 | **Yes** |
| [9](#9-wait-until-20-alone-answers) | Wait until 2.0 alone answers | No |
| [10](#10-hop-2-the-laptop-to-production-20-and-the-read-back) | Hop 2: the laptop's copy to production 2.0, and every card read back | Writes the cards |
| [11](#11-the-checks) | Terry's page, the API suite's clock-free tier, the command suite, the log | Writes and removes `zz acceptance` cards |
| [12](#12-keep-20-and-20s-deploy-job-lands) | Keep 2.0, and 2.0's deploy job lands | CI deploys 2.0 again |
| [13](#13-the-tag-and-the-report) | The tag `v2.0.0`, and the report | No |

[Putting 1.0 back](#putting-10-back) says when to roll back, and how. **`C:\Projects\swimcoach` is not part of the
sitting**: it stays 1.0's checkout, whose command already reaches 2.0, until
[Later, on Terry's word](#later-on-terrys-word-cprojectsswimcoach-becomes-20s-checkout).

## Before the sitting

- **Terry's word.** He gave it on 2026-12-18 at about 7:20pm EST: "let's move to the swap". He has seen what restarts
  at the swap (1.0's `docs/planning/2.0-questions.md`, items 18, 21 and 23), and the architect confirms he accepts it.
- **The architect gives** the commit to deploy (`COMMIT`, the head of `main`), and has **2.0's deploy job** pull
  request ready in `SixbucksSolutions/swimcoach-2`, which the architect merges at
  [step 12](#12-keep-20-and-20s-deploy-job-lands). **1.0's code does not change:** 1.0 stops deploying at
  [step 2](#2-10s-repository-stops-deploying) by its workflows being turned off.
- **Nothing else merges to 2.0's `main` from step 2 until step 12 is done**, because a push there changes what step 12
  deploys. Documentation pushes to 1.0's `main` still work while its workflows are off, because admins bypass its
  ruleset, and they deploy nothing.
- **Terry adds two repository secrets to `SixbucksSolutions/swimcoach-2`** before step 12: `CLOUDFLARE_API_TOKEN`, a
  Cloudflare API token that can deploy Workers on his account (Account, Workers Scripts, Edit), and
  `CLOUDFLARE_ACCOUNT_ID`. The names are Wrangler's own environment variables. He MAY add them at any time before.
- **Terry SHOULD close the page on his devices from [step 8](#8-deploy-20) until
  [step 10](#10-hop-2-the-laptop-to-production-20-and-the-read-back) has matched.** For about two minutes 2.0's board
  is empty: an open page sees every project leave and come back, and every red card comes back as a new needs-you
  item, which chimes and jumps the page (UX-126, UX-127, UX-187). The same would happen on 1.0 with the same board.
- **Agents MAY keep reporting, and the sitting MAY start as soon as it is ready** (Terry, 2026-12-18, through the
  architect: "I am the only user so it isn't disruptive"). The keeper's own reporter MAY keep running. Instead, the
  time from hop 1 to hop 2 SHOULD be short, and [step 5](#5-the-log-and-a-short-gap) says what a report or a stop in
  that gap costs.

## The rules of the sitting

- **Production is the one Worker touched, and every `wrangler` line names it, `--name swimcoach`, with no `--env`.**
  The deploy uses `wrangler.jsonc`'s top level, which is production's. `--env test` MUST NOT be given: it would
  deploy `swimcoach-test`'s settings. [Step 4](#4-check-wranglerjsonc-against-the-live-record) shows, before anything
  is deployed, that the top level reached Wrangler.
- **Wrangler MUST be the one 2.0 pins, 4.176.0, from the clone's own `node_modules`, and every `%WR%` line MUST run
  with the clone as the current folder.** `%WR%` runs the keeper's own wrapper, 1.0's `scripts\wrangler.ps1`, with
  `pwsh`, as [real-address.md](real-address.md#the-rules-of-every-run) says, which gives Wrangler the keeper's
  credentials for that one run. This document names no credential. Step 1's `%WR% --version` is the proof.
- **Every point of real-address.md's [rules](real-address.md#the-rules-of-every-run) on how arguments reach Wrangler,
  on `--message` texts, on `wrangler exit` lines and on `.json` records holding a warning binds this sitting too.**
  The messages in this document contain no `&`, `|`, `^`, `%`, `<`, `>` or double quote.
- **No gradual deployment.** Every deploy and rollback here sends all traffic to one version, and passes
  `--durable-objects-code-update-mode immediate` (swap.md). Cloudflare does not support a gradual deployment with
  `exports`.
- **No lifecycle change to `Board`:** no migration, no change to its `exports` entry, no rename, no delete
  (swap.md). Rollbacks cannot cross one.
- **The records stay off the repository.** `%REC%` holds Terry's board: every card's project, milestone, ask and
  counts. It MUST NOT be committed, attached or pasted anywhere but to the architect, and only the lines this
  document asks for. It is deleted when the architect says the sitting is done.
- **No secret, account ID, address or version ID goes into the report.** The carry-over prints each service's address
  on its `From:` and `To:` lines, and the log prints every request's: write `<removed>` in each place before sending.
- **Run it in one cmd window, top to bottom**, so the variables set in step 0 stay set. Two more windows hold the log
  ([step 5](#5-the-log-and-a-short-gap)) and the laptop's local service
  ([step 6](#6-hop-1-production-10-to-the-laptop)). The commands are for typing into cmd, not for a batch file; from a
  batch file, each `npm` and `npx` line MUST start with `call`.
- **Never improvise a command that is not in this document.** A check that does not show what it expects is a
  result: write it down, then do what that step says.
- **Report every probe line, and the start of every step from 8 on, with the time it ran**, in `h:mmam` form, in the
  laptop's time zone.
- **From step 8 on, [When to put 1.0 back](#when-to-put-10-back) decides.**
- **swap.md's last MUST, that steps 3 to 5 of its outline run as one try/finally that puts 1.0 back, is not carried
  here, and that is a departure the architect accepted on 2026-12-18.** A sitting that keeps 2.0 when it succeeds
  cannot be one try/finally. [When to put 1.0 back](#when-to-put-10-back) replaces it: **from step 8 on, every failure
  path in this document ends in [Putting 1.0 back](#putting-10-back), or goes to the architect**, who decides whether
  to put 1.0 back.

## 0. Get ready

```bat
set "RUN=0142"
set "COMMIT=<the commit the architect gives>"
set "CLONE=%TEMP%\swimcoach-2-0142"
set "REC=%TEMP%\swimcoach-2-0142-records"
set "CFG=%USERPROFILE%\.secrets\swimcoach\cli.json"
set "V1=C:\Projects\swimcoach"
set "WRANGLER_HIDE_BANNER=true"
git clone -c core.autocrlf=false https://github.com/SixbucksSolutions/swimcoach-2.git "%CLONE%"
git -C "%CLONE%" checkout --detach %COMMIT%
git -C "%CLONE%" rev-parse HEAD
mkdir "%REC%"
cd /d "%CLONE%"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File %V1%\scripts\wrangler.ps1"
node --version
```

- `rev-parse` MUST print `%COMMIT%` in full, and `node --version` MUST print `v26.` and more. If not, stop and report
  it.
- **`CFG` is production's `cli.json`**, the file every agent's command reads (`contract/cli.md` section 5). The
  probes, the record and the suites read it themselves and never print it.
- **`V1` is 1.0's checkout on the laptop.** The keeper's wrapper lives there, and so does the local 1.0 service of
  step 6. It stays there through the sitting.
- **Every `%WR%` line from here on MUST run in `%CLONE%`.** If the window changes folder, run `cd /d "%CLONE%"` first.

## 1. Install and build the page

```bat
npm ci
npm ci --prefix acceptance
npm run build
%WR% --version
```

- Both installs MUST end without an error. `npm run build` MUST end with `Built the page in` and the clone's
  `dist\page` folder.
- **`%WR% --version` MUST print `4.176.0`.** If it prints anything else, stop and report it. Nothing has changed.

## 2. 1.0's repository stops deploying

**Today every push to 1.0's `main` deploys 1.0** (the plan, section 4, item 4), and one after the swap would undo it.
**So every active workflow of 1.0's repository is turned off here, with no change to 1.0's code**, before anything is
recorded, so that no push can change the version step 3 records either. Besides `CI`, 1.0's repository holds
throwaway probe workflows, and this document does not read them to learn which deploy, so **every workflow that shows
`active` MUST be turned off**. The keeper runs, in the first window:

```bat
gh workflow list --all --repo SixbucksSolutions/swimcoach > "%REC%\2-workflows-before.txt"
type "%REC%\2-workflows-before.txt"
```

- **Each line is a workflow's name, its state and its ID**, separated by tabs. Write down the name and ID of every
  line whose state is `active`: these, and only these, are turned on again if 1.0 is put back.
  `2-workflows-before.txt` keeps them if the window closes.
- Then turn each of them off by its ID, one line per workflow, and list them again:

```bat
gh workflow disable <the ID of an active workflow> --repo SixbucksSolutions/swimcoach
gh workflow list --all --repo SixbucksSolutions/swimcoach > "%REC%\2-workflows-after.txt"
type "%REC%\2-workflows-after.txt"
```

- **`2-workflows-after.txt` MUST show no workflow as `active`.** Each one turned off shows `disabled_manually`. If one
  is still `active`, run its `disable` line again; if it stays `active`, stop and tell the architect. Nothing has
  changed in production.
- Then check that no run that started before is still going:

```bat
gh run list --repo SixbucksSolutions/swimcoach --limit 10 > "%REC%\2-runs.txt"
type "%REC%\2-runs.txt"
```

- **Every line MUST start with `completed`.** A line that starts with `queued`, `waiting`, `pending`, `requested` or
  `in_progress` is a run that MAY still deploy: wait, and run the two lines again until every line starts with
  `completed`. A run of 1.0's `CI` takes about 11 minutes. Production MAY then run a new 1.0 version, which step 3
  records as it finds it.
- **From here on, a push to 1.0's `main` runs nothing and deploys nothing.** Documentation pushes still land, because
  admins bypass 1.0's ruleset.
- **If the sitting stops before step 8**, 1.0 still runs and its workflows are off. The architect decides whether to
  turn them on again before the next sitting, with one `gh workflow enable <ID> --repo SixbucksSolutions/swimcoach`
  line for each workflow `2-workflows-before.txt` shows `active`.

## 3. Record what production runs now

Nothing in steps 3 to 7 changes production.

```bat
%WR% deployments status --name swimcoach > "%REC%\3-status.txt" 2>&1
type "%REC%\3-status.txt"
```

- **Exactly one version MUST be at 100%.** If two are, a gradual deployment is under way: stop and report it.
- Set `BEFORE` to that version's ID, by hand from the output. It is 1.0's, the version
  [Putting 1.0 back](#putting-10-back) restores. `3-status.txt` keeps it if the window closes.

```bat
set "BEFORE=<the version ID at 100%>"
%WR% versions view %BEFORE% --name swimcoach --json > "%REC%\3-live-version.json" 2> "%REC%\3-live-version.err"
type "%REC%\3-live-version.json"
type "%REC%\3-live-version.err"
```

Then the probe. **It is the one probe of this document**, and every later step that says "the probe" means this
one-line `node -e` command, typed in full:

```bat
node -e "const c=JSON.parse(process.getBuiltinModule('fs').readFileSync(process.env.CFG,'utf8').replace(/^\uFEFF/,''));const base=c.url.replace(/\/+$/,'');const ok=!new URL(base).hostname.startsWith('swimcoach-test.');console.log('Production, not swimcoach-test: '+ok);if(!ok)process.exit(3);const h={'CF-Access-Client-Id':c.access_client_id,'CF-Access-Client-Secret':c.access_client_secret};const g=(p,x)=>fetch(base+p,{headers:{...h,...x},redirect:'manual'});const s='/api/2026-12-15/state';Promise.all([g(s),g(s,{'Swimcoach-Test-Now':'1794573043'}),g('/js/page/main.js'),g('/fonts/InterVariable-latin.woff2')]).then(async([a,b,m,f])=>{let n='';if(a.status===200){try{n=' ('+(await a.json()).milestones.length+' milestones)'}catch{n=' (not a state body)'}}console.log('State: '+a.status+n+'; with the test clock header: '+b.status+'; 2.0 files: '+m.status+' '+f.status)}).catch(e=>{console.log('Probe: the request did not complete ('+e.name+(e.cause&&e.cause.code?', '+e.cause.code:'')+')');process.exit(2)})"
```

Expected here, with `<n>` the number of cards on Terry's board:

```text
Production, not swimcoach-test: true
State: 200 (<n> milestones); with the test clock header: 400; 2.0 files: 404 404
```

- **Why the probe asks for two of 2.0's files.** In production, 1.0 and 2.0 answer the state, and the state with the
  test clock header, exactly alike: `200` and `400` (`contract/api.md` section 9). So, unlike `swimcoach-test`, whose
  1.0 ran an older API, the state alone cannot tell them apart. `/js/page/main.js` and
  `/fonts/InterVariable-latin.woff2` are 2.0's own page files (`docs/design.md` 2.6): 2.0 answers each `200`, and 1.0
  `404`. Each request MAY reach either version while both run, so `2.0 files` shows each request's version.
- If the first line says `false`, `cli.json` names `swimcoach-test`: stop and report it. A `302`, `401` or `403`
  means Access did not let the token through: stop and report it. A state that is not `200`, or a `2.0 files` that is
  not `404 404`, is not 1.0 as expected: stop and report it. Nothing has changed.
- **`Probe: the request did not complete (<name>, <code>)`, with exit 2**, means a request never reached production:
  the laptop's network, or the address. It prints the error's name and code only, never the address. **Wherever the
  probe runs, that line is retried like any other line that is not what the step expects**, as step 9 says: every 30
  seconds, up to 10 tries. Here, before anything has changed, a tenth such line means stop and report it.

## 4. Check `wrangler.jsonc` against the live record

**The whole of `wrangler.jsonc`'s top level MUST be checked against production's live version record before the
deploy** (`docs/design.md` 4.2; swap.md). Open the clone's `wrangler.jsonc` beside `3-live-version.json`, and check
each row:

| What | The live record MUST show | If it does not |
| --- | --- | --- |
| How `Board` is declared | `script_runtime.exports` exactly `{"Board":{"type":"durable-object","storage":"sqlite"}}`, as the top level's `exports` says, and no `migration_tag` or `migrations` anywhere | Stop: a deploy could make a lifecycle change, and a rollback cannot cross one |
| The `BOARD` binding | A Durable Object binding named `BOARD` of the class `Board` | Stop |
| The `ASSETS` binding | An assets binding named `ASSETS` | Stop |
| `ACCESS_TEAM_DOMAIN` | A text binding whose value is exactly the top level's `ACCESS_TEAM_DOMAIN` | Stop: 2.0 would answer every request with `401` |
| `ACCESS_AUD` | A text binding whose value is exactly the top level's `ACCESS_AUD`, not `env.test`'s | Stop, for the same reason |
| `SWIMCOACH_TEST_CLOCK` | No such binding: production MUST NOT define it (`api.md` 9) | Stop |
| Anything else | No other binding or secret | Stop, and report the names only, never a value |
| `compatibility_date` | Not later than `2026-12-16`, the file's | Stop if it is later |

The record's `main_module`, handlers and version metadata are expected to differ: they are 1.0's code, which 2.0
replaces. **Any `Stop` here changes nothing, ends the sitting, and goes to the architect**, who corrects the file
first (design 4.2).

**This sitting cannot see production's routes or cron triggers.** They are not in a version's record, Wrangler 4.176.0
has no command that reads them, and `wrangler deploy` lists only those `wrangler.jsonc` declares, which is none, and
leaves the Worker's own as they are. So they stay as they are through the deploy. The swap relies on the keeper's
reading of the deployed 1.0 on 2026-12-17 (`docs/design.md` 4.2), which found no route; Terry MAY confirm in
Cloudflare's dashboard, on the Worker's settings, that it has no route and no cron trigger.

Then the dry run, which also checks that the deploy has `Board`'s export:

```bat
%WR% deploy --config "%CLONE%\wrangler.jsonc" --name swimcoach --dry-run > "%REC%\4-dry-run.txt" 2>&1
type "%REC%\4-dry-run.txt"
findstr /c:"no live" "%REC%\4-dry-run.txt"
findstr /c:"SWIMCOACH_TEST_CLOCK" "%REC%\4-dry-run.txt"
node -e "const fs=process.getBuiltinModule('fs');const w=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/^\s*\/\/.*$/gm,''));const t=w.env.test.vars.ACCESS_AUD,p=w.vars.ACCESS_AUD;const m=/env\.ACCESS_AUD \(\x22([0-9a-f]+)/.exec(fs.readFileSync(process.argv[1],'utf8'));console.log('ACCESS_AUD deployed: '+(!m?'not shown':t.startsWith(m[1])&&!p.startsWith(m[1])?'env.test':p.startsWith(m[1])?'top level, which is production':'neither'))" "%REC%\4-dry-run.txt"
```

- **The last line MUST print `ACCESS_AUD deployed: top level, which is production`.** It is real-address.md's check,
  which there had to print `env.test`; here the deploy is production's. `env.test` means `swimcoach-test`'s settings
  would deploy: stop. On the EC2 host, on 2026-12-18, this dry run printed `top level, which is production`.
- **Both `findstr` lines MUST print nothing.** A `no live exports entry` warning means Wrangler does not see `Board`'s
  export, and a deploy without it is reconciled "against an empty config" (swap.md): stop. A `SWIMCOACH_TEST_CLOCK`
  line means the test clock would deploy to production: stop.
- The dry run MUST read the assets from the clone's `dist\page`, MUST list exactly `env.BOARD (Board)` as a Durable
  Object, `env.ASSETS`, `env.ACCESS_TEAM_DOMAIN` and `env.ACCESS_AUD`, and MUST end with `--dry-run: exiting now.`
- **It warns that "Multiple environments are defined", and that warning is expected.** Wrangler suggests `--env=""`
  for the top level; this document does not pass an empty argument through the wrapper, and the check above shows the
  top level arrived.

## 5. The log, and a short gap

**The log first.** Open a second cmd window and start it. Leave it running until the sitting ends, or until 1.0 alone
answers after a rollback. It shows every request production gets, 1.0's now and 2.0's after the deploy, so a report or
a stop that arrives during the sitting shows in it:

```bat
set "CLONE=%TEMP%\swimcoach-2-0142"
set "REC=%TEMP%\swimcoach-2-0142-records"
set "WRANGLER_HIDE_BANNER=true"
cd /d "%CLONE%"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File C:\Projects\swimcoach\scripts\wrangler.ps1"
%WR% tail swimcoach --format pretty >> "%REC%\tail.txt" 2>&1
```

- Every point of real-address.md's [step 3a](real-address.md#3a-watch-the-workers-log-in-a-second-window) binds it:
  `tail` names the Worker as its first argument; if it ends by itself, run the same line again at once and write down
  the time; end it with Ctrl+C and `Y`; remove every address and identifier before sending any of it, and never send a
  line that looks like a token.
- **Terry's own page polls every 5 seconds while it is open**, so the log is busy. What counts is a `POST` to
  `/api/2026-12-15/report` or `/api/2026-12-15/stop`.
- **The architect confirms that no suite is pointed at production.**

**Agents MAY keep reporting through the sitting**, and the keeper's own reporter MAY keep running (Terry, 2026-12-18:
"I am the only user so it isn't disruptive"). So **the time from hop 1 to the end of hop 2 SHOULD be as short as the
steps allow**: steps 6 to 10 run straight through, with nothing between them but what they say. What that gap costs
(tools/carry-over/README.md, "At the swap"):

| Sent in the gap | What happens |
| --- | --- |
| A report to 1.0, after hop 1 and before the deploy | Lost: 2.0 shows the card as hop 1 read it until that agent's next report |
| A report to 2.0, after the deploy and before hop 2 reaches that card | Kept: hop 2 skips a card 2.0 already holds, and an agent's report is newer than the carry's |
| A stop, to 1.0 after hop 1, or to 2.0 before hop 2 reaches that card | Undone: hop 2 brings the card back, and the stop MUST be sent again |

**The keeper reads production's state just before hop 1 and after hop 2**, with `record.ts save`, which prints counts
and times only, and compares them ([step 7](#7-what-reached-10-after-hop-1) and
[step 10](#10-hop-2-the-laptop-to-production-20-and-the-read-back)). **Every milestone that differs goes to Terry,
through the architect**, with what the table above says happened to it.

### The tail check

**A tail can go silent without ending.** On 2026-12-18 the tail of the 7:05pm deploy to `swimcoach-test` kept
running until 7:22pm, but its file held only the keeper's own probe at 7:05pm, though Terry used the page on two
devices for about 17 minutes. Steps 10 and 11 read the log to tell an agent's stop from a missing card and to find
every `500`, so **the keeper MUST run this check before [step 6](#6-hop-1-production-10-to-the-laptop), before hop 2
in [step 10](#10-hop-2-the-laptop-to-production-20-and-the-read-back), and before step 11's
[log reading](#11-the-checks)**, in the first window. It sends production one request to a path of its own,
`/tail-check-` and the time in milliseconds, and looks for that path in `tail.txt` once a second for 10 seconds:

```bat
node -e "const fs=process.getBuiltinModule('fs');const c=JSON.parse(fs.readFileSync(process.env.CFG,'utf8').replace(/^\uFEFF/,''));const base=c.url.replace(/\/+$/,'');const k='/tail-check-'+Date.now();const f=process.getBuiltinModule('path').join(process.env.REC,'tail.txt');fetch(base+k,{headers:{'CF-Access-Client-Id':c.access_client_id,'CF-Access-Client-Secret':c.access_client_secret},redirect:'manual'}).then(r=>{console.log('Sent '+k+': '+r.status);let i=0;const w=()=>{const ok=fs.existsSync(f)&&fs.readFileSync(f,'utf8').includes(k);if(ok||++i>=10){console.log('Tail: '+(ok?'live, it logged '+k:'silent, '+k+' is not in tail.txt after 10 seconds'));process.exit(ok?0:1)}setTimeout(w,1000)};w()}).catch(e=>{console.log('Tail: silent, the request did not complete ('+e.name+(e.cause&&e.cause.code?', '+e.cause.code:'')+')');process.exit(2)})"
```

- **It MUST print `Tail: live, it logged /tail-check-<n>`.** The first line, `Sent /tail-check-<n>: 404`, is the
  request; both 1.0 and 2.0 answer the path `404` (measured on local services). A `302`, `401` or `403` there means
  Access refused the token before the Worker saw it: stop and report it, as step 3 says.
- **`Tail: silent, the request did not complete (<name>, <code>)`, with exit 2**, means the check's request never
  reached production, so it cannot show the tail is delivering: **it is treated as silent**, as below. It never prints
  the address.
- **`Tail: silent, ...` means the tail is not delivering.** In the second window, end the tail with Ctrl+C and `Y`,
  run step 5's `%WR% tail` line again, write down the time, and run this check again in the first window.
- **If the restarted tail is still silent, write it down with both times, tell the architect, and go on.** What it
  costs depends on where it is run:

  | Silent before | What the log can no longer show |
  | --- | --- |
  | Step 6 | A stop sent in the gap (step 5's table), so step 11 cannot name one for the architect to ask about |
  | Hop 2 in step 10 | An agent's stop: a `Missing:` line can no longer be cleared by the log, and goes to the architect |
  | Step 11's log reading | Every `500`, exception and error of the sitting: step 11's log reading cannot pass, and goes to the architect |

- **Each check is reported**, its lines with the time it ran, beside the probe lines.

## 6. Hop 1: production 1.0 to the laptop

**First, [the tail check](#the-tail-check).** It MUST read `live`, or be handled as it says.

**Start the local 1.0 service** in a third cmd window, from 1.0's checkout, with the test clock off and no command,
and leave it running until step 10 says to stop it (tools/carry-over/README.md, "At the swap"):

```bat
cd /d C:\Projects\swimcoach
node tools\local-service\run.ts
```

- It prints one line, `Ready. Config file: <path>`. Each start is a new, empty board on 127.0.0.1.
- **If it prints `did not start` or anything else, stop it with Ctrl+C**, and report it. Nothing has changed.

Back in the first window, set `LOCAL` to the path the `Ready.` line names. Then read production 1.0, carry it to the
laptop, `--dry-run` first, and read the laptop's copy, one line after another:

```bat
set "LOCAL=<the config file the Ready line names>"
node tools\carry-over\run.ts --from "%CFG%" --to "%LOCAL%" --dry-run > "%REC%\6-hop-1-dry-run.txt" 2>&1
echo carry exit %ERRORLEVEL%
type "%REC%\6-hop-1-dry-run.txt"
```

- **The dry run MUST print `carry exit 0`**, `From: <removed> (<CFG's path>), <n> milestones.`,
  `To: <removed> (<LOCAL's path>), 0 milestones.`, one `Would send` line for each milestone, and
  `Dry run: <n> reports would be sent, 0 skipped, nothing sent.` `<n>` is the number of cards on Terry's board.
- Exit 1 with `answered HTTP 404` for the `--to` side means 1.0's checkout serves an older API than production's:
  stop the local service, and report it. Nothing has changed.

```bat
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\6-prod-1.0.json"
node tools\carry-over\run.ts --from "%CFG%" --to "%LOCAL%" > "%REC%\6-hop-1.txt" 2>&1
echo carry exit %ERRORLEVEL%
type "%REC%\6-hop-1.txt"
node tools\carry-over\record.ts save --config "%LOCAL%" --out "%REC%\6-local.json"
node tools\carry-over\record.ts compare "%REC%\6-prod-1.0.json" "%REC%\6-local.json"
echo record exit %ERRORLEVEL%
```

- **`6-prod-1.0.json` is the read before hop 1**: production 1.0's state body, byte for byte. Its `Saved` line gives
  the count of milestones and the newest report's time.
- **Hop 1 MUST print `carry exit 0`** and end with `Done: <m> reports sent to <removed>, 0 skipped.`, with a `Sending`
  and a `Sent` line for each.
- **`6-local.json` is the record**: what hop 1 carried, and what hop 2 sends. Every later comparison but step 7's is
  with it.
- **The comparison SHOULD print `Match: every kept field of every milestone, and the order.` and `record exit 0`.** It
  compares each field the carry-over keeps (`agent`, `project` and `milestone` as spelled, `active_hours`,
  `cap_hours`, the five lanes, `needs_me`, `finished`, `total`, `mode`, `metrics.work`, `metrics.clock` and
  `metrics.rtr`) and the order. Its `Newest report:` line differs, and that is expected: the local service stamps its
  own time (tools/carry-over/README.md, "What changes at the swap"). A `Differs:`, `Extra:` or `Missing:` line is an
  agent's report or stop in the second between the read and the carry: the record holds the newer one. Write each
  down for Terry, and go on.
- **If hop 1 does not exit 0, nothing has changed in production.** Stop the local service with Ctrl+C, report the
  outputs, and stop.

## 7. What reached 1.0 after hop 1

**At once, read production 1.0 again**, and compare it with the record. Then go to step 8 at once, whatever it shows:

```bat
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\7-prod-1.0-last.json"
node tools\carry-over\record.ts compare "%REC%\6-local.json" "%REC%\7-prod-1.0-last.json"
```

- **`Match` means nothing the carry keeps reached 1.0 since hop 1.** The `Newest report:` line differs, as in step 6.
- **A `Differs:` or `Extra:` line is a report sent to 1.0 after hop 1, and it is lost** until that agent's next
  report. **A `Missing:` line is a stop sent to 1.0 after hop 1, which hop 2 will undo.** Write each down for Terry.
  Neither is a reason to wait or to run hop 1 again: the gap is short, and agents MAY report.
- `7-prod-1.0-last.json` is 1.0's board as the deploy finds it, give or take the seconds to the deploy, and what
  [Putting 1.0 back](#putting-10-back) compares 1.0's board with.

## 8. Deploy 2.0

```bat
%WR% deploy --config "%CLONE%\wrangler.jsonc" --name swimcoach --message "localswim 0142: the swap to 2.0" --durable-objects-code-update-mode immediate > "%REC%\8-deploy.txt" 2>&1
echo wrangler exit %ERRORLEVEL%
type "%REC%\8-deploy.txt"
node -e "const fs=process.getBuiltinModule('fs');const w=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/^\s*\/\/.*$/gm,''));const t=w.env.test.vars.ACCESS_AUD,p=w.vars.ACCESS_AUD;const m=/env\.ACCESS_AUD \(\x22([0-9a-f]+)/.exec(fs.readFileSync(process.argv[1],'utf8'));console.log('ACCESS_AUD deployed: '+(!m?'not shown':t.startsWith(m[1])&&!p.startsWith(m[1])?'env.test':p.startsWith(m[1])?'top level, which is production':'neither'))" "%REC%\8-deploy.txt"
%WR% deployments status --name swimcoach > "%REC%\8-status.txt" 2>&1
type "%REC%\8-status.txt"
```

- **Write down the time the deploy ended.** Step 9 counts from it.
- **Check these first:** the output MUST say `Uploaded swimcoach`, name no other Worker, and the check MUST print
  `ACCESS_AUD deployed: top level, which is production`. If either fails, go to [Putting 1.0 back](#putting-10-back)
  at once, and report it as the first thing.
- Then: `wrangler exit 0`, and in `8-status.txt` one version at 100% that is not `%BEFORE%`, whose message is
  `localswim 0142: the swap to 2.0` in full. A message cut at its first space means the wrapper split a quoted
  argument: report it with the rest.
- If the deploy fails and `8-status.txt` shows `%BEFORE%` alone at 100%, nothing changed: report the output, stop the
  local service, and stop. If any other version is at 100%, go to [Putting 1.0 back](#putting-10-back).

Set `AFTER` to the new version's ID, and read its record:

```bat
set "AFTER=<the new version ID at 100%>"
%WR% versions view %AFTER% --name swimcoach --json > "%REC%\8-new-version.json" 2> "%REC%\8-new-version.err"
type "%REC%\8-new-version.json"
```

- Expected: `script_runtime.exports` unchanged from step 4, the same `BOARD`, `ASSETS`, `ACCESS_TEAM_DOMAIN` and
  `ACCESS_AUD` bindings, no `SWIMCOACH_TEST_CLOCK`, and `compatibility_date` `2026-12-16`: the top level exactly.
  Anything else is a failure: go to [Putting 1.0 back](#putting-10-back).

## 9. Wait until 2.0 alone answers

**For up to a minute after a deploy, some requests still reach 1.0** (1.0's `2.0-questions.md`, item 23). In that
minute `state` MAY answer `500`, or 1.0's board, and nothing lasting comes of it: run 3 at `swimcoach-test` saw about
20 seconds of overlap and no `500`. Hop 2 MUST NOT start inside it, or a report MAY reach 1.0's board instead.

Run the probe, the `node -e` line of step 3, every 30 seconds:

```bat
powershell -NoProfile -Command Start-Sleep 30
```

**2.0 alone reads `2.0 files: 200 200`:**

```text
Production, not swimcoach-test: true
State: 200 (0 milestones); with the test clock header: 400; 2.0 files: 200 200
```

- **Go on to step 10 after two such lines in a row, 30 seconds apart, the second at least 60 seconds after the deploy
  ended.** 2.0's board holds only what agents have sent it since the deploy, so its count is 0 or a few, and 1.0's is
  `<n>`. The files decide; the count is a second sign.
- **Every other line is retried**, up to 10 tries, 5 minutes in all:

  | The line reads | Which version answered |
  | --- | --- |
  | `State: 200 (<n> milestones)` | Most likely 1.0 answered the state |
  | `2.0 files: 200 404` or `404 200` | A mixed pair: 2.0 one request, 1.0 the other |
  | `2.0 files: 404 404` | 1.0 answered both |
  | A `500` in either state place | 2.0's Worker reaching a board object that still runs 1.0's class (real-address.md, run 2); check `tail.txt`, and report it |
  | `State: 404` with `400` | **On `swimcoach-test` this was a mixed pair**, its 1.0 serving an older API. Production's 1.0 serves the same API as 2.0, so here neither answered as expected: retry, and report it |
  | `Probe: the request did not complete (...)` | Neither: the request never reached production (step 3). It counts as a try |

- **If the tenth try is still not 2.0 alone, that is a failure:** keep the log running, and go to
  [Putting 1.0 back](#putting-10-back).
- `with the test clock header: 200` means the test clock is on in production: go to
  [Putting 1.0 back](#putting-10-back) at once.
- A `302`, `401` or `403` means Access, or 2.0's check of its assertion, refused the token: Terry's page and every
  agent are refused too. Go to [Putting 1.0 back](#putting-10-back) at once, and report it.

## 10. Hop 2: the laptop to production 2.0, and the read-back

`--dry-run` first, then the carry, then every card read back and compared with the record, **with the probe just
before hop 2 and again right after the read-back**, so that a late answer from 1.0 cannot pass for 2.0's board. **Hop
2 always passes `--skip-existing`**: an agent MAY have reported to 2.0 since the deploy, the carry-over refuses a target
that holds any card without it, and with it a card 2.0 already holds is skipped and the agent's newer report kept:

```bat
node tools\carry-over\run.ts --from "%LOCAL%" --to "%CFG%" --skip-existing --dry-run > "%REC%\10-hop-2-dry-run.txt" 2>&1
echo carry exit %ERRORLEVEL%
type "%REC%\10-hop-2-dry-run.txt"
```

- **The dry run MUST print `carry exit 0`**, `From: <removed> (<LOCAL's path>), <m> milestones.`, and a `To:` line
  whose count is 0 or a few. **If `To:` shows about `<n>` milestones, or the dry run skips every card, the state came
  from 1.0**: send nothing, go back to step 9's probe, and run this step again once it reads 2.0 alone twice.

**Then [the tail check](#the-tail-check)**, which MUST read `live`, or be handled as it says. **Then the probe**, the
`node -e` line of step 3, typed in full. **It MUST read 2.0 alone, `2.0 files: 200 200`**, with
a state count of 0 or a few. Any other line: send nothing, go back to step 9, and run this step again from the dry run
once the probe reads 2.0 alone twice. Then hop 2 and the read-back:

```bat
node tools\carry-over\run.ts --from "%LOCAL%" --to "%CFG%" --skip-existing > "%REC%\10-hop-2.txt" 2>&1
echo carry exit %ERRORLEVEL%
type "%REC%\10-hop-2.txt"
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\10-prod-2.0.json"
node tools\carry-over\record.ts compare "%REC%\6-local.json" "%REC%\10-prod-2.0.json"
echo record exit %ERRORLEVEL%
```

**Then the probe once more.** **It MUST read 2.0 alone, `2.0 files: 200 200`**, now with a count near `<m>`. If it
does not, the read-back MAY have read 1.0's board, whose cards match the record too: its `Match` proves nothing. Go back
to step 9's probe, and once it reads 2.0 alone twice, run the probe, then the `save` and `compare` lines with
the next read-back's name in place of `10-prod-2.0.json`, as below, then the probe again. Hop 2 is not run again for
this.

- **Hop 2 MUST print `carry exit 0`**, and end with `Done: <k> reports sent to <removed>, <s> skipped.`, where `<k>`
  and `<s>` add up to `<m>`. Each `Skipped` line is a card an agent reported to 2.0 first, and is kept: write it down
  for Terry.
- **The read-back SHOULD print `Match: every kept field of every milestone, and the order.` and `record exit 0`.**
  Its `Newest report:` line differs, as in step 6: 2.0 stamps the carry's own time. Every trend, chart and time
  restarts, as tools/carry-over/README.md, "What changes at the swap", lists, and Terry has accepted (item 18).
- **A `Differs:` or `Extra:` line is an agent's report to 2.0**, before hop 2 reached its card or after: newer than the
  record, and kept. Write each down for Terry, and go on.
- **Then stop the local service** with Ctrl+C in its window, once nothing is `Missing:`. Its board and its config file
  go with it. **Terry MAY open his page again now.**
- **Tell Terry, through the architect, of every milestone that differed** in steps 6, 7 and 10, by the table in
  [step 5](#5-the-log-and-a-short-gap): lost until its agent's next report, kept, or a stop undone that MUST be sent
  again.

**Each read-back of this step after the first gets its own name: `10-prod-2.0-2.json`, then `10-prod-2.0-3.json`,
and so on, the next number not yet in `%REC%`, whichever path below or above asks for it.** `save` refuses a name that
exists, with exit 2: then take the next number. **The read-back that counts is the newest whose probe after it read
2.0 alone**, and steps 11 and [Putting 1.0 back](#putting-10-back) compare with it. Set `READBACK` to it once this
step is done, and keep it in the report; if the window closes, it is the highest number in `%REC%` that passed:

```bat
set "READBACK=%REC%\<the read-back that counts, for example 10-prod-2.0.json>"
```

**If hop 2 or the read-back does not pass:**

- **Hop 2 stopped part way** (exit 1, with `Stopped after ...`): run the hop 2 line again as it is, since
  `--skip-existing` sends only what 2.0 does not hold yet, then the `save` and `compare` lines with the next
  read-back's name in place of `10-prod-2.0.json`, then the probe.
- **A `Missing:` line**: if the tail check before hop 2 read `silent` twice, the log cannot clear it: tell the
  architect, who decides, and run nothing more for it. Otherwise, look in `tail.txt` for a `POST` to
  `/api/2026-12-15/stop` after hop 2 ended. If there is one,
  an agent stopped that card, and the line is not a failure: write it down for Terry. If there is none, run hop 2
  again, as above. If a second run still leaves one missing with no stop in the log, go to
  [Putting 1.0 back](#putting-10-back).
- **Do not stop the local service until nothing is missing**, or until 1.0 is back.

## 11. The checks

**Terry's page.** The probe, once more, then the page itself:

```bat
node -e "const c=JSON.parse(process.getBuiltinModule('fs').readFileSync(process.env.CFG,'utf8').replace(/^\uFEFF/,''));const base=c.url.replace(/\/+$/,'');const h={'CF-Access-Client-Id':c.access_client_id,'CF-Access-Client-Secret':c.access_client_secret};const g=p=>fetch(base+p,{headers:h,redirect:'manual'});Promise.all([g('/'),g('/manifest.webmanifest'),g('/healthz')]).then(([a,b,d])=>console.log('Page: '+a.status+' '+a.headers.get('content-type')+'; manifest: '+b.status+'; healthz: '+d.status)).catch(e=>{console.log('Page: the request did not complete ('+e.name+(e.cause&&e.cause.code?', '+e.cause.code:'')+')');process.exit(2)})"
```

- Expected: the probe reads 2.0 alone with `<n>` milestones, and the second line reads
  `Page: 200 text/html; charset=utf-8; manifest: 200; healthz: 200`.
- **`Page: the request did not complete (<name>, <code>)`, with exit 2**, means the page's requests never reached
  production. It is retried as step 9's lines are, every 30 seconds, up to 10 tries, with the probe before each. If
  the tenth still does not complete, tell the architect at once: the laptop cannot reach production, which says
  nothing yet of Terry's page, and Terry's own look decides it.
- **Then Terry opens the page on his devices, from the home screen as he always does, and says what he sees**, through
  the architect: his cards, with the verdicts item 18 lists. Nothing on his side changes (the plan, turn 10's proof).

**The API suite's clock-free tier and the command suite**, one after the other, never at once:

```bat
node acceptance\api\run.ts --config "%CFG%" --suite clock-free > "%REC%\11-api-clock-free.txt" 2>&1
echo suite exit %ERRORLEVEL%
type "%REC%\11-api-clock-free.txt"
node acceptance\cli\run.ts --command bin\swimcoach.cmd --config "%CFG%" --allow-remote > "%REC%\11-cli.txt" 2>&1
echo suite exit %ERRORLEVEL%
type "%REC%\11-cli.txt"
```

- **A pass is `suite exit 0` for each:** `ℹ tests 41` and `ℹ pass 41` for the API tier, as real-address.md's step 6
  shows it, and `ℹ tests 56` and `ℹ pass 56` for the command suite, as CI's `windows` job runs it. The first and
  last lines of each name the address: write `<removed>`.
- **What they write, and why that is allowed here.** Both write only milestones of projects named
  `zz acceptance <run>`, with no ask and no card in Needs Terry, so no card turns red and nothing chimes, and both end
  by stopping every `zz acceptance` milestone still listed (`acceptance/README.md`). The clock-free tier MAY run
  against production; 1.0's qualification ran it there. The command suite's real-service cases say the same of
  themselves ("This MAY be Terry's own board"), and it needs `--allow-remote` to send anything off the laptop. Each
  sends the command through `bin\swimcoach.cmd`, 2.0's command from the clone, to production 2.0. Terry MAY see a
  `zz acceptance` card for a few seconds.
- **If any case fails, MUST NOT run it again to get a pass.** Keep the file, and go to
  [When to put 1.0 back](#when-to-put-10-back).

**Then show that the suites left nothing lasting:**

```bat
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\11-prod-2.0-after.json"
node tools\carry-over\record.ts compare "%READBACK%" "%REC%\11-prod-2.0-after.json"
echo record exit %ERRORLEVEL%
```

- Expected: `Match: ...` and `Newest report: the same, <time>.`, with `record exit 0`. An `Extra:` line naming a
  `zz acceptance` project means a suite left one: report it. Any other line is an agent's report: report it, and go
  on.

**The log.** In the second window, keep the tail running. In the first, run [the tail check](#the-tail-check), which
MUST read `live`, or be handled as it says, and then:

```bat
findstr /c:"/api/2026-12-15/stop" "%REC%\tail.txt"
findstr /i /c:"exception" /c:"error" /c:" 500" /c:"failed unexpectedly" "%REC%\tail.txt"
```

- **A `stop` from before the suites started** is an agent's: write down its time. One between step 6 and step 10
  was undone by hop 2 (tools/carry-over/README.md): the architect asks its agent to send it again.
- The second `findstr` finds more than it needs to; read each line it prints.
- **Every `500`, exception, error or `The request failed unexpectedly.`** is reported whole, with the identifiers
  removed. A `500` in the minute of step 9 whose entry says `does not implement the method` is item 23's window, and
  expected. Any other is a failure: [When to put 1.0 back](#when-to-put-10-back).

## 12. Keep 2.0, and 2.0's deploy job lands

**The architect says whether 2.0 is kept**, once Terry has seen his page and steps 10 and 11 have passed. Then, in
this order:

1. **Terry's two secrets are in `SixbucksSolutions/swimcoach-2`** ([Before the sitting](#before-the-sitting)). The
   job fails closed without them, so a merge without them deploys nothing and fails its `deploy` job.
2. **The architect merges 2.0's deploy job pull request.** From that merge on, every push to 2.0's `main` deploys
   2.0 to production once `check` and `windows` pass (`docs/design.md` 4.2). This is the minute the deploy moves from
   1.0's repository to 2.0's.
3. **The keeper watches the first one**, about 25 minutes later, when CI's `deploy` job has run:

```bat
gh run list --repo SixbucksSolutions/swimcoach-2 --branch main --limit 3
%WR% deployments status --name swimcoach > "%REC%\12-status.txt" 2>&1
type "%REC%\12-status.txt"
```

- **The `deploy` job MUST succeed**, and `12-status.txt` MUST show one version at 100%, new, whose message names the
  merge commit. Then run the probe until it reads 2.0 alone, as step 9 says, and the board again:

```bat
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\12-prod-2.0-after-ci.json"
node tools\carry-over\record.ts compare "%REC%\11-prod-2.0-after.json" "%REC%\12-prod-2.0-after-ci.json"
echo record exit %ERRORLEVEL%
```

- Expected: `Match: ...` with `record exit 0`, or only `Differs:` and `Extra:` lines for cards agents reported in the
  minutes between, which `tail.txt`'s `POST` entries show. This is 2.0 deployed over 2.0 for the first time, and its
  board survives it. A `Missing:` line with no stop in the log, or any other result, goes to the architect at once;
  it is not a reason to put 1.0 back by itself.
- **If the `deploy` job fails**, production still runs `%AFTER%`, which is what this sitting deployed. Report the
  job's log to the architect; nothing more is done here.
- **Then end the log** with Ctrl+C and `Y` in its window, and close that window and the local service's.

## 13. The tag and the report

**The architect makes the tag `v2.0.0` at the merge commit of 2.0's deploy job pull request**, the commit step 12's CI
deploy put on production, once step 12 has passed. That pull request sets `package.json`'s version to `2.0.0`, so
`swimcoach --version` prints `swimcoach 2.0.0` from that commit on. The keeper sends the architect, as text, with every
address and version ID removed:

- `%COMMIT%`, Wrangler's version and Node's, and the time each step from 8 on began.
- The whole of `2-workflows-before.txt`, `2-workflows-after.txt` and the last `2-runs.txt`: workflow names, states and
  IDs, and runs, none of them a secret.
- The whole of `3-status.txt`, `3-live-version.json`, `3-live-version.err`, `8-new-version.json`, `4-dry-run.txt`,
  `8-deploy.txt`, `8-status.txt` and `12-status.txt`, the rows of step 4's table as checked, each with what the
  record showed, and every `wrangler exit` line.
- Every probe line, with its time, and every line of [the tail check](#the-tail-check), with its time and each
  restart of the tail.
- **From the records, only these lines, never the files**: each `Saved` line, each `compare` output whole, and each
  carry-over's output with the `Sending` lines' bodies left out and the addresses removed. The bodies are Terry's
  cards.
- The whole of `11-api-clock-free.txt` and `11-cli.txt`, and the `suite exit` lines.
- From `tail.txt`: every entry with a `500`, an exception, an error or `The request failed unexpectedly.`, whole; every
  `POST` to `/stop` with its time; the times the tail ended by itself; and how many entries there are in all.
- What Terry said he saw.
- Any step that did not do what this document expects, and what was done about it.
- **If 1.0 was put back:** what [Putting 1.0 back](#putting-10-back) asks for.

**Keep the clone and `%REC%` until the architect says the sitting is done.** Then remove both: `cd /d %TEMP%`,
`rd /s /q "%CLONE%"` and `rd /s /q "%REC%"`.

## When to put 1.0 back

**From step 8 on, the keeper MUST put 1.0 back at once, with no one's word, when:**

- The deploy's output names another Worker, or its check does not print `top level, which is production` (step 8).
- The new version's record is not the top level exactly (step 8).
- The probe does not read 2.0 alone within 10 tries, or reads the test clock on, or a `302`, `401` or `403` (step 9).
- A second hop 2 still leaves a card missing, with no agent's stop in the log (step 10).
- Terry's page does not load, or does not show his cards (step 11).

**The keeper MUST tell the architect at once, and MUST put 1.0 back unless the architect says to keep 2.0, when:**

- A case of either suite fails (step 11).
- The log shows a `500`, an exception or an error outside step 9's minute (step 11).
- Anything else in steps 8 to 12 does not do what this document expects.

**After step 12**, 2.0 is kept, and a rollback is the architect's decision with Terry's word, never the keeper's
alone. Then, before rolling back, **2.0's deploy job MUST be stopped**, or the next push to 2.0's `main` deploys 2.0
over 1.0 again: Terry, or the architect, removes the secret `CLOUDFLARE_API_TOKEN` from 2.0's repository, and the job
then fails closed.

## Putting 1.0 back

**Production is involved, so it goes fast, but nothing here is improvised.** `RUN` is `0142`.

### What is lost, and carrying it back

**After a rollback, 1.0's board is as it was at the deploy, and what reached 2.0 in between is lost:** a report to
2.0 since the deploy, beyond the carry's own, and a stop sent to 2.0. 2.0's board stays in its own object, but cannot
be read once 1.0 answers. Agents MAY report during the sitting, so 2.0 MAY hold newer reports than 1.0 by then.
**If the probe reads `State: 200` from 2.0, save its board first and compare it with hop 2's read-back**, the one
`READBACK` names (step 10). Before step 10 has set it, there is none: run the `save` line alone, and go on to
[The rollback](#the-rollback).

```bat
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\R-prod-2.0.json"
node tools\carry-over\record.ts compare "%READBACK%" "%REC%\R-prod-2.0.json"
```

- **If it prints `Match`**, or the rollback is urgent (a `302`, `401` or `403`, the test clock on, or no `200`),
  go straight to [The rollback](#the-rollback).
- **Otherwise, and only if the architect says it matters**, carry it back in two hops, as the swap did:
  1. In the third window, start a local 2.0 service from the clone: `cd /d "%CLONE%"` and
     `node tools\local-service\run.ts`. Set `BACK` to its `Ready.` line's path in the first window.
  2. `node tools\carry-over\run.ts --from "%CFG%" --to "%BACK%"`, which MUST exit 0. Then roll back, below.
  3. Once 1.0 alone answers and its board has matched the record, both below: `node tools\carry-over\run.ts --from
     "%BACK%" --to "%CFG%" --skip-existing --dry-run`, then the same without `--dry-run`. `--skip-existing` sends only
     the cards 1.0 does not hold, so a card added on 2.0 comes back. Then stop the local service with Ctrl+C.
  - **A card 1.0 already holds is not carried back**: its agent's next report puts it right. **A stop sent to 2.0**
    shows as `Missing:` in the comparison above, and MUST be sent to 1.0 again: the architect asks its agent. A
    `zz acceptance` card that comes back is removed by the next suite run.
  - This was rehearsed on the EC2 host on 2026-12-18 ([How it was rehearsed](#how-it-was-rehearsed)).

### The rollback

**First, find `BEFORE`, 1.0's version.** It is in the keeper's own output, and this document does not name it:

- **In the same window**, it is `%BEFORE%`, set in step 3. Check with `echo Before: %BEFORE% Run: %RUN%`.
- **Otherwise, it is in `%REC%\3-status.txt`**: the one version shown there at 100%. Run
  `type "%REC%\3-status.txt"`, then `set "BEFORE=<that version ID>"` and `set "RUN=0142"`.
- **If `3-status.txt` is lost**, run `%WR% deployments list --name swimcoach`. This sitting's deployment carries the
  message `localswim 0142: the swap to 2.0`; the deployment just before it is 1.0's, and the version it has at 100% is
  `BEFORE`. `versions list` MUST NOT be used for this. If `deployments list` does not show that message, stop and ask
  the architect. **MUST NOT guess.**

Then take these steps in order, and stop at the first after which `deployments status` shows `%BEFORE%` alone at
100%:

1. Roll back to the version step 3 recorded. **`%BEFORE%` and `%RUN%` MUST be set**: a rollback with no version rolls
   back one version, which is not necessarily 1.0's. If `echo` prints `Before: %BEFORE%` or `Run: %RUN%`, that one is
   not set: set it again as the list above says.

```bat
echo Before: %BEFORE% Run: %RUN%
%WR% rollback %BEFORE% --name swimcoach --message "localswim %RUN%: back to 1.0" --yes --durable-objects-code-update-mode immediate > "%REC%\R-rollback.txt" 2>&1
echo wrangler exit %ERRORLEVEL%
type "%REC%\R-rollback.txt"
%WR% deployments status --name swimcoach > "%REC%\R-status.txt" 2>&1
type "%REC%\R-status.txt"
```

   It has worked when `R-status.txt` shows `%BEFORE%` alone at 100%, with the message `localswim 0142: back to 1.0`.

2. If that fails, run the rollback above once more.
3. If it fails again, deploy the version directly:

```bat
%WR% versions deploy %BEFORE%@100 --name swimcoach --message "localswim %RUN%: back to 1.0" --yes --durable-objects-code-update-mode immediate > "%REC%\R-versions-deploy.txt" 2>&1
type "%REC%\R-versions-deploy.txt"
%WR% deployments status --name swimcoach
```

4. If Cloudflare refuses that too, stop. Change nothing more, and send the architect every output at once, who tells
   Terry. **MUST NOT deploy anything from 1.0's checkout to fix it**: what that would do to a Worker 2.0 was deployed
   over is not known, and the decision is Terry's.

### Then check that 1.0 alone answers

Run the probe of step 3, every 30 seconds as step 9 does. **1.0 alone reads as step 3 did**:

```text
Production, not swimcoach-test: true
State: 200 (<n> milestones); with the test clock header: 400; 2.0 files: 404 404
```

- **Two such lines in a row, 30 seconds apart**, and 1.0 is back. Every other line is retried, up to 10 tries, 5
  minutes in all:

  | The line reads | Which version answered |
  | --- | --- |
  | `2.0 files: 200 404` or `404 200` | A mixed pair: 2.0 one request, 1.0 the other |
  | `2.0 files: 200 200` | 2.0 answered both |
  | `State: 200` with a count other than `<n>` | 2.0 answered the state, or 1.0's board changed: compare below |
  | `State: 404` with `400` | **On `swimcoach-test` this was a mixed pair**, its 1.0 serving an older API. Production's 1.0 serves the same API as 2.0, so here neither answered as expected: retry, and report it |
  | A `500` in either state place | 1.0's Worker reaching a board object that still runs 2.0's class, the deploy window of item 23 the other way; check `tail.txt` |
  | A `302`, `401` or `403` in either place | Access refused the token: report it with the rest |
  | `Probe: the request did not complete (...)` | Neither: the request never reached production (step 3). It counts as a try |

- **If the tenth try still does not read 1.0 alone, stop retrying, and check what Cloudflare deploys:**

```bat
%WR% deployments status --name swimcoach > "%REC%\R-status-after-probe.txt" 2>&1
type "%REC%\R-status-after-probe.txt"
```

  - **If it shows `%BEFORE%` alone at 100%**, Cloudflare has put 1.0 back and 2.0 still answers. Change nothing
    more: no rollback, no deploy. Keep the log running, and tell the architect at once, with every probe line and
    its time, `R-status.txt` and `R-status-after-probe.txt`. The architect decides what follows.
  - **If it does not**, the rollback did not hold. Take the next of the numbered steps above, after the last one
    taken, and run the probe again, up to 10 times. If step 4 is the next, stop there, as it says.

**Then 1.0's board, compared with the record:**

```bat
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\R-prod-1.0-back.json"
node tools\carry-over\record.ts compare "%REC%\7-prod-1.0-last.json" "%REC%\R-prod-1.0-back.json"
echo record exit %ERRORLEVEL%
```

- Expected: `Match: ...` and `Newest report: the same, <time>.`, with `record exit 0`: 1.0's board as step 7 read it
  just before the deploy. Run it before any carry back, which adds cards. A `Differs:`, `Extra:` or `Missing:` line
  MAY be an agent's report or stop in the seconds between step 7 and the deploy, which `tail.txt` shows: report it.
  The swap proof showed a board surviving a stand-in's deploy (swap.md). Any other result goes to the architect at
  once, whole.
- **2.0's class running in 1.0's object changes nothing 1.0 reads** (1.0's `docs/planning/2.0-questions.md`, item
  21, answered 2026-12-18 at 7:23pm EST by the keeper, a 1.0 session, as behavior, and recorded in 1.0's repository at
  commit `b8bafee`; its MUST is met): while 2.0 is deployed, 1.0's object wakes for its daily alarm under 2.0's
  class, which makes its own empty `sc2_` tables there and never touches another (`docs/design.md` 2.5). 1.0 reads,
  serves and prunes its board as before. **The one difference: 1.0's daily prune of old samples MAY run up to a day
  late** after the rollback, because the alarm 2.0's class left is the one that fires. Nothing needs doing about it.
- Once 1.0 is back, stop the log with Ctrl+C, stop any local service with Ctrl+C, and report.

**Report**, beside what step 13 lists: the `echo Before:` and `wrangler exit` lines, the whole of `R-rollback.txt`,
`R-status.txt`, and of `R-versions-deploy.txt` and `R-status-after-probe.txt` if they ran, every probe line with its
time, and every `Saved` line and comparison of this section.

**Then 1.0's workflows are turned on again**, exactly those `%REC%\2-workflows-before.txt` shows `active` (step 2),
so that 1.0 deploys from its repository as before, and 2.0's deploy job stays stopped. One `enable` line for each, by
its ID, then the list:

```bat
type "%REC%\2-workflows-before.txt"
gh workflow enable <the ID of a workflow that was active> --repo SixbucksSolutions/swimcoach
gh workflow list --all --repo SixbucksSolutions/swimcoach
```

- `workflow list` MUST show each of those workflows as `active`, and every other one as `2-workflows-before.txt`
  showed it. Turning them on runs nothing by itself; the next push to 1.0's `main` deploys 1.0, as before the sitting.

## What is left on production afterwards

- **2.0 at the version CI deployed in step 12**, with Terry's cards carried, and their trends, charts and times
  restarted (item 18).
- **2.0's board object**, `swimcoach-2.0-board`, holds the cards in its `sc2_` tables. For up to a minute after the
  deploy, 1.0's class MAY have run in it and made its own tables there; 2.0 ignores them (design 2.5).
- **1.0's board object stays in the namespace, as it was at the deploy.** 2.0 never opens it (design 2.6). Its daily
  alarm wakes it under 2.0's class, and 2.0's class makes only its own empty `sc2_` tables there, which change
  nothing 1.0 reads if it is ever put back; only its daily prune MAY run up to a day late (item 21).
- **1.0's repository no longer deploys, and 2.0's deploys on every push to `main`** (`docs/design.md` 4.2).
- **`C:\Projects\swimcoach` is still 1.0's checkout.** Its command reaches production 2.0, which speaks the same API,
  so agents' reports arrive. It becomes 2.0's checkout [later, on Terry's word](#later-on-terrys-word-cprojectsswimcoach-becomes-20s-checkout).
- **1.0's workflows are off**, each one `2-workflows-before.txt` showed `active` (step 2), and 1.0's code is
  unchanged.

## Later, on Terry's word: `C:\Projects\swimcoach` becomes 2.0's checkout

**This does not run in the sitting.** Agents run the command by its absolute path,
`C:\Projects\swimcoach\bin\swimcoach.cmd` (`docs/agents/swimcoach-reporting.md`), with `cli.json` from its default
place. That folder is 1.0's checkout, and its command already reaches production 2.0, which speaks the same API, so
nothing in the swap needs this. It runs when Terry says, after the sitting is done.

**What moves with 1.0's checkout:** it is the keeper's own folder. It holds the keeper's wrapper
`scripts\wrangler.ps1`, the keeper's reporter `scripts\report-milestones.ps1` and its `scripts\milestones.json`, and
anything else the keeper runs from it. All of them change path. The keeper chooses the new place,
`C:\Projects\swimcoach-1.0` unless the architect says otherwise, tells the architect, and updates whatever starts
them, its own session's folder included. [Putting 1.0 back](#putting-10-back) then uses the wrapper at the new place.

1. **Nothing MAY run from `C:\Projects\swimcoach` while it moves**: no session, no reporter, no watcher, no service,
   and no `%WR%` line. Windows refuses to move a folder in use. If the move is refused, stop and tell the architect;
   nothing is broken.

```bat
set "CFG=%USERPROFILE%\.secrets\swimcoach\cli.json"
set "REC=%TEMP%\swimcoach-2-0142-later"
set "WRANGLER_HIDE_BANNER=true"
mkdir "%REC%"
move C:\Projects\swimcoach C:\Projects\swimcoach-1.0
set "V1=C:\Projects\swimcoach-1.0"
set "WR=pwsh -NoProfile -ExecutionPolicy Bypass -File %V1%\scripts\wrangler.ps1"
git clone -c core.autocrlf=false https://github.com/SixbucksSolutions/swimcoach-2.git C:\Projects\swimcoach
cd /d C:\Projects\swimcoach
git rev-parse HEAD
npm ci
npm ci --prefix acceptance
```

- `rev-parse` MUST print the head of 2.0's `main`, which CI has deployed. Both installs MUST end without an error:
  the command needs the runtime packages, and the suite its own.

2. **The command suite there**, as the plan's section 4, item 5 asks, through the local service, as CI's `windows`
   job runs it. It writes nothing to production:

```bat
node tools\local-service\run.ts -- node acceptance\cli\run.ts --command bin\swimcoach.cmd > "%REC%\L-cli-local.txt" 2>&1
echo suite exit %ERRORLEVEL%
type "%REC%\L-cli-local.txt"
```

- A pass is `suite exit 0`, `ℹ tests 56` and `ℹ pass 56`.

3. **A report from the agents' path reaches production 2.0.** The `swimcoach.cmd` lines run the command exactly as an
   agent does, by its absolute path and with no `--config`, so it reads `%USERPROFILE%\.secrets\swimcoach\cli.json`
   by itself. The project's name starts `zz acceptance`, so the suites' own clean-up covers it, and it has no ask and
   no card in Needs Terry, so nothing turns red:

```bat
C:\Projects\swimcoach\bin\swimcoach.cmd --version
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\L-before.json"
C:\Projects\swimcoach\bin\swimcoach.cmd report --agent claude --project "zz acceptance 0142" --milestone swap --active-hours 0.1 --cap-hours 1 --ready-for-work 1 --in-progress 0 --needs-terry 0 --ready-for-review 0 --completed 0
echo command exit %ERRORLEVEL%
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\L-reported.json"
node tools\carry-over\record.ts compare "%REC%\L-before.json" "%REC%\L-reported.json"
C:\Projects\swimcoach\bin\swimcoach.cmd stop --project "zz acceptance 0142" --milestone swap
echo command exit %ERRORLEVEL%
node tools\carry-over\record.ts save --config "%CFG%" --out "%REC%\L-stopped.json"
node tools\carry-over\record.ts compare "%REC%\L-before.json" "%REC%\L-stopped.json"
```

- **`--version` MUST print `swimcoach 2.0.0`**, 2.0's version, not 1.0's: the one change Terry can see (vision
  section 1).
- The report MUST print `Reported zz acceptance 0142 swap: 0 of 1 finished, 0.1 of 1 h used. New on the board.` and
  `command exit 0`. The first comparison MUST show an `Extra:` line for `"zz acceptance 0142 swap"`, and end
  `No match.`: production 2.0 holds the report. Any other line is an agent's report or stop in those seconds.
- The stop MUST print `Stopped tracking zz acceptance 0142 swap.` and `command exit 0`, and the last comparison MUST
  NOT name `"zz acceptance 0142 swap"`. It prints `Match: ...` unless an agent reported meanwhile.
- **If the report or the stop fails**, `C:\Projects\swimcoach` is not working for agents: tell the architect at once.
  Until it is fixed, `move` it aside and move 1.0's checkout back, whose command reaches production 2.0 as before.

4. **The keeper keeps `C:\Projects\swimcoach` at 2.0's `origin/main`**, as it kept 1.0's, and sends the architect
   the outputs above. Then `rd /s /q "%REC%"`.

## How it was rehearsed

On the EC2 host, on 2026-12-18, from 7:28pm to 7:35pm EST and again at 7:44pm, with no credential and nothing
deployed. Three local
services stood in for production 1.0, the laptop's service and production 2.0: two of 1.0's, started from 1.0's
checkout with its `tools/local-service`, and one of 2.0's, from this repository. Five cards were reported to the first
with 2.0's command: an ask, a card in Needs Terry, a done milestone, two asks in Needs Terry, and a milestone over its
cap.

| What | What it showed |
| --- | --- |
| The probe against 1.0 | `State: 200 (4 milestones); with the test clock header: 400; 2.0 files: 404 404` |
| The probe against 2.0 | `State: 200 (5 milestones); with the test clock header: 400; 2.0 files: 200 200` |
| The probe against a config naming `swimcoach-test.` | `Production, not swimcoach-test: false`, exit 3, nothing sent |
| The probe, the page line and the tail check against a config whose host does not resolve | `Probe: the request did not complete (TypeError, ENOTFOUND)`, and the same for `Page:` and `Tail: silent,`; exit 2 each, and the host in none of them. The probe line before this change printed it twice, in an uncaught `getaddrinfo ENOTFOUND` |
| `save` of production 1.0's stand-in | `Saved ...: 5 milestones, newest report ..., now ....` |
| Hop 1's dry run, hop 1, `save` of the laptop's copy, `compare` | 5 would be sent; 5 sent, 0 skipped; `Match` |
| `save` of 1.0's stand-in again, `compare` with the first `save` | `Newest report: the same`, `Match` |
| Hop 2's dry run, hop 2, `save` of 2.0's stand-in, `compare` with the record | 5 would be sent; 5 sent; `Match` |
| At 7:44pm, three cards: a report to 1.0's stand-in after hop 1, then step 7's `compare` | `Differs:` naming the card and every changed field: lost until its agent's next report |
| Then a report to 2.0's stand-in before hop 2, and hop 2 without `--skip-existing` | Refused: `the target already holds 1 milestone, and nothing was sent`: why hop 2 always passes it |
| Hop 2 with `--skip-existing`, its dry run first, then `compare` with the record | 2 would be sent, 1 skipped; 2 sent, 1 skipped; `Differs:` for the agent's newer card, kept |
| A second hop 2 | Refused, exit 1, nothing sent |
| `save` over a file that is there | Refused, exit 2, the file unchanged |
| **The negative control:** a report and a stop sent to production 1.0's stand-in after hop 1 | `Missing:` for the stopped card, `Differs:` naming every changed field of the reported one, `No match`, exit 1 |
| A report that changes no kept field | `Match`, with the newest report's time changed |
| The carry-back: a new card, a changed card and a stop sent to 2.0's stand-in, then 2.0 to a local 2.0, then to 1.0 with `--skip-existing` | The new card sent back, the cards 1.0 held skipped; the comparison named the stopped card `Missing:` |

`tools/carry-over/snapshot.test.ts` holds `save` and `compare` to the same in CI. The production dry run, without a
credential, printed `ACCESS_AUD deployed: top level, which is production`, listed `env.BOARD (Board)`, `env.ASSETS`,
`env.ACCESS_TEAM_DOMAIN` and `env.ACCESS_AUD` and no `SWIMCOACH_TEST_CLOCK`, and ended `--dry-run: exiting now.`
Without a credential it cannot read the live `exports`, so the `no live exports entry` check is the keeper's alone.

**The tail check**, at about 8:27pm EST the same day, against a local 2.0 service and a local 1.0 service, with a
`tail.txt` written by hand: both answered `Sent /tail-check-<n>: 404`. With no `tail.txt`, and with one holding only
other requests, it printed `Tail: silent, ...` after 10 seconds and exited 1; with the path written into `tail.txt` 3
seconds after the request, it printed `Tail: live, ...` and exited 0. Wrangler 4.176.0's `--format pretty` writes each
request as its method, its whole URL, its outcome and its time, so the path is in the line; a real tail's line was not
rehearsed here.

**What was not rehearsed:** anything of Cloudflare's, which `swimcoach-test`'s three runs and the swap proof showed
(real-address.md, swap.md); cmd's reading of the one-line probes, which follow the form the keeper ran there; and the
laptop's paths.
