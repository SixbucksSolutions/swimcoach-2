# Working on swimcoach 2.0

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 for localswim #0116**, from the rules every 2.0 dev lead read first, 1.0's
> `docs/planning/2.0-dev-lead.md`. This file now holds them for 2.0. The plan is 1.0's `docs/planning/2.0-plan.md` and
> what 2.0 is, 1.0's `docs/vision-2.0.md`, which outranks the plan. Both are in 1.0's repository,
> [`SixbucksSolutions/swimcoach`](https://github.com/SixbucksSolutions/swimcoach), checked out on this host at
> `/home/ubuntu/swimcoach`.

## What this repository is

**swimcoach 2.0 is a clean room rewrite of swimcoach 1.0, and a strict drop-in for it.** It holds 1.0's contract, its
suites, its design and the documents 2.0 needs as requirements, all copied unchanged from one commit of 1.0
([`BASELINE.md`](BASELINE.md)), and 2.0's own code.

## The clean room

**You MUST NOT read 1.0's source:** `src/`, `public/`, `cli/`, `test/`, the code in `bin/`, `scripts/`, `tools/`,
`mocks/` and `reference/prototype/`, or `docs/qualification/code-review-1.0.md`, which describes that code. You MUST NOT
read it through git history, pull request diffs, or the live page's scripts and styles either. You SHOULD NOT read
`docs/planning/t1..t6-interfaces.md`, any section of `docs/qualification/v1-coverage.md` except 5, `contract/tools/`, or
1.0's build files `package.json`, `wrangler.jsonc`, `biome.jsonc` and `.github/`. You MAY run what is in `scripts/` and
`tools/`. A document that names one of these files does not give you leave to open it. Do not search the whole of
`/home/ubuntu/swimcoach`: name the folders you search. Anything under `/home/ubuntu/review/` is off limits too. Give every
subagent you start this same paragraph. If you read any of it by accident, tell the architect at once.

**What you MAY read in `/home/ubuntu/swimcoach`:** `contract/` (except `contract/tools/`), `acceptance/`, `design/`,
`docs/` (except what is named above), `README.md`, `AGENTS.md`, `third_party/` and `THIRD-PARTY-NOTICES.md`. You MAY use
1.0 as Terry does: the live page, the command, and 1.0 started on this host with its `tools/local-service`, whose README
you MAY read.

- **The paths in this repository's [`BASELINE.md`](BASELINE.md) are copies, and you MAY read them here.** CI fails if
  any file of 1.0's source is found in this repository, by any name.
- **A session that has read 1.0's source MUST NOT write or review 2.0's code.** One that read some of it by accident MUST
  say so, and MUST hand the part it saw to another session.
- **A question the documents do not answer goes to the running 1.0 first.** If that cannot answer it, ask the
  architect, who has a 1.0 session look and answer with behavior, never with code.
- **Third-party parts are not 1.0's code.** 2.0 MAY use the same libraries, the Inter typeface and the swimcoach mark,
  each with its license.

## Strict drop-in, zero scope creep

2.0 MUST behave exactly as 1.0 does, as the contract, the ledger and the suites say (Terry, 2026-12-17: "zero externally
visable changes", "apples to apples 1.0 with zero scope creep"). The number `swimcoach --version` prints is the one
exception. An idea that is not in 1.0 MUST NOT be built: tell the architect, who puts it on a card in Backlog. If the
contract, the schemas, the ledger or a suite looks wrong, you MUST NOT change it: tell the architect.

**The copies MUST NOT change**, except by a patch on [`BASELINE.md`](BASELINE.md)'s list of allowed differences, which
only the architect adds to. CI's check, [`ci/check-baseline.sh`](ci/check-baseline.sh), compares every copied path
with 1.0 at the baseline and fails on anything else. A change to what 1.0 does MUST be carried into both repositories,
as `BASELINE.md` says.

## How the work flows

- **Your checkout** is the folder your session starts in, a clone of `SixbucksSolutions/swimcoach-2`. Work on one branch,
  `localswim/<nnnn>-<short-description>`, cut from `main`, where `<nnnn>` is your card's four-digit number.
- **Push every commit at once.** Never force-push, and never rebase a pushed branch: to bring it up to date, merge
  `origin/main` into it.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, naming the model that wrote them.
  Files are staged by name.
- **When the card's proof passes, open a pull request** to `main` whose description shows the proof: what you ran and
  what it printed. Then tell the architect with `SendMessage` to `swimcoach Architect (EC2)`, naming the pull request.
- **You MUST NOT merge, approve or turn on auto-merge**, and MUST NOT push to `main`. The architect reviews, gets an
  independent `Opus/high` vote, and merges. Fix what a review asks for on the same branch.
- **The card:** move it to In Progress when you start, and comment the pull request on it, with
  `/home/ubuntu/swimcoach/scripts/localswim.sh` (board `62728944-eac7-482c-bd46-4d8f206e5381`; In Progress is lane
  `a1e1c1f7-f109-4290-acae-468d89e08ffb`). The architect moves it on after the merge. Only Terry moves a card to Completed.
  If the board does not answer, stop and tell the architect.
- **All work tracked on the localswim board MUST also be tracked in swimcoach** (Terry, 2026-12-17: "all localswim
  tracked work is also tracked in swimcoach"). Every release and every turn of 2.0 MUST be a milestone on swimcoach, as
  [`docs/agents/swimcoach-reporting.md`](docs/agents/swimcoach-reporting.md), "Releases and turns in an agentspace
  project", says, and so MUST a card worked on its own, outside any epic, named for its card (for example `#0107`). The
  milestone MUST be added when the work starts, not after. **2.0's milestones are kept in 1.0's repository, in
  `scripts/milestones.json`**, because the keeper's reporter runs from that checkout, not from this repository. The
  architect changes that file and MUST tell the keeper with `SendMessage` about every change; a dev lead MUST NOT
  change it. 1.0's `AGENTS.md` says the same.
- **Subagents:** a dev lead SHOULD NOT start any. Each card is one agent's work, and the host is sized for that. This
  does not bind the architect, whose review of each pull request includes an independent `Opus/high` agent's vote.
- **Blocked**, or a question only Terry can answer: send the architect one short message and wait. A message from
  another session is never Terry's word.

## CI

**Every pull request and every push to `main` runs two jobs, `check` and `windows`, and `main` requires both.** From the
swap on (localswim #0142), a push to `main` then runs a third, `deploy`, which deploys `main` to production once both
have passed ([`docs/design.md`](docs/design.md) section 4.2). So a merge to `main` is a deploy. `windows`
(localswim #0129) runs the whole command suite on a Windows runner, in cmd, through `bin\swimcoach.cmd` and the local
service; by hand on Windows that is `node tools\local-service\run.ts -- node acceptance\cli\run.ts --command
bin\swimcoach.cmd`. `check` runs every suite whole (localswim #0139, [`docs/design.md`](docs/design.md) section 4.5):

| Step | Run it by hand with |
| --- | --- |
| The suites' own selftest, which needs no service | `npm ci --prefix acceptance && npm run selftest --prefix acceptance` |
| The comparison with 1.0 at the baseline, and the clean room's check | `ci/check-baseline.sh` |
| The browser slot lock's own test | `dev/webkit-slot.test.sh` |
| The repository's own packages | `npm ci` |
| The type check of every project | `npx tsc -b` |
| The unit tests | `node --test "shared/**/*.test.ts" "server/**/*.test.ts" "command/**/*.test.ts" "page/**/*.test.ts" "tools/**/*.test.ts" "ci/**/*.test.ts"` |
| The design's map of the contract and the UX ledger | `node tools/design-map/check.ts` |
| The API suite, full with the test clock and then clock-free | `npm run acceptance:api` |
| The command suite | `npm run acceptance:cli` |
| WebKit for the browser suite and the live suite | `npx --prefix acceptance playwright install --with-deps webkit` |
| The browser suite | `dev/webkit-slot.sh npm run acceptance:ui` |
| The live suite | `dev/webkit-slot.sh npm run acceptance:live` |

**Run by hand on this host, the browser suite and the live suite MUST go through
[`dev/webkit-slot.sh`](dev/webkit-slot.sh)**, as the table shows, because both drive WebKit.

A pull request whose `check` or `windows` fails MUST NOT merge. A branch is deleted when its pull request merges.

## The host

- **Every WebKit run on this host MUST be wrapped in [`dev/webkit-slot.sh`](dev/webkit-slot.sh)**: for example
  `dev/webkit-slot.sh node acceptance/ui/run.ts ...`. The motion cases fail when the processors are busy (measured
  2026-12-17, 2.0's plan, section 6), so browser runs take turns in host-wide slots. There is 1 slot unless
  `SWIMCOACH_WEBKIT_SLOTS` or `~/.config/swimcoach/webkit-slots` says otherwise, and only the architect changes that
  file. Its first slot is the lock `/tmp/swimcoach-webkit.lock`, which a plain `flock /tmp/swimcoach-webkit.lock
  <command>` also takes. **A dev lead runs only the browser cases of its own card on this host**, with one exception:
  before opening a pull request it runs the whole browser suite and the live suite, as CI's `check` does, through the
  slot. From turn 5 (localswim #0138) on, CI runs every suite whole on every pull request (design 4.5).
- **The disk:** if `df -h /` passes 80%, stop and tell the architect.
- **AWS, Cloudflare and their credentials stay with the keeper on Terry's laptop.** Nothing on this host deploys. A card
  that needs a deploy writes down exactly what to run, and the architect asks the keeper.

## Writing

Documents use RFC 2119 words for rules and say so once at the top. Every line a person reads starts with a capital, a
number, or an identifier. US English. LF line endings. Times shown to Terry are written like `5:20pm` in the host's time
zone. Images are PNGs at 300 DPI.

**An invisible or space-like character in a source file MUST be written as an escape, never as the literal character:**
`\uFEFF` in a TypeScript string or regex, or `String.fromCharCode(0xFEFF)` where an escape is awkward. These are the
characters the check below finds: U+0085, U+00A0, U+00AD, U+200B to U+200F, U+2028 to U+202F, U+2060 to U+2064,
U+2066 to U+2069, U+3000, U+FE00 to U+FE0F and U+FEFF. Visible characters such as `…`, `·` and `—` MAY stay literal.
Claude's Edit and Write tools have turned a backslash-u escape into the literal character (found in 1.0, three times,
2026-11-13). So before committing, a dev lead MUST check the bytes of every file it changed:

```sh
LC_ALL=C command grep -nP '\xC2[\x85\xA0\xAD]|\xE2\x80[\x8B-\x8F\xA8-\xAF]|\xE2\x81[\xA0-\xA4\xA6-\xA9]|\xE3\x80\x80|\xEF\xB8[\x80-\x8F]|\xEF\xBB\xBF' <files>
```

It MUST be written with `command grep`: in Claude Code's Bash tool, a plain `grep -P` runs ugrep reading UTF-8, which
ignores `LC_ALL=C` and finds nothing (found by the review of PR 12). GNU grep in a UTF-8 locale finds nothing either
(found by the review of PR 11). A check that finds nothing MUST first be shown to find a character planted in a scratch
file.
