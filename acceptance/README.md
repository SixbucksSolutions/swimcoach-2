# API acceptance suite

RFC 2119 keywords; the capitals are load-bearing. The suite is black box: it speaks HTTP to a running
swimcoach and checks every answer against [`contract/`](../contract/). It imports nothing from `src/`,
`cli/`, `test/` or `public/` (a Biome rule enforces it), so V2 runs it unchanged. Design and decisions:
`docs/planning/t4-interfaces.md`, "MVP-09".

It is its own npm package, like `cli/`. The root `postinstall` runs `npm ci --prefix acceptance`, so
`npm ci` at the root installs it. It is never part of `npm test` or `npm run check`: it needs a running
service. Its own selftest, which needs none, runs in `npm run check`.

## Run it on this machine

```
npm run acceptance:api
```

This needs no deployment, no credential and no network, and takes about 15 seconds. It starts the service
from this checkout with [`tools/local-service`](../tools/local-service/README.md) and runs both tiers on it:
`full` with the test clock on, then `clock-free` with it off. CI's required `check` job runs the same command
on every pull request and every push to `main`, before the browser suite, so a red API suite blocks a merge.

The suite knows nothing about that tool. It gets a config file, as it does for a deployment, so V2 brings its
own way to start a service and runs the suite unchanged.

## Run it against a deployment

```
node acceptance/api/run.ts --config <file> --suite clock-free|full
```

Both flags are required. There is no default config and no `--url`.

| Flag                 | Meaning                                                                                                                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--config <file>`    | A JSON file shaped like the CLI's config ([`contract/cli.md`](../contract/cli.md) section 5): `url`, `access_client_id`, `access_client_secret`. The secret goes only to the `url` beside it |
| `--suite clock-free` | Cases that send no `Swimcoach-Test-Now` header. MAY run against production                                                                                                                   |
| `--suite full`       | Every case. Needs a service with the test clock on: the local one, or the test deployment                                                                                                    |

Production uses `cli.json`. The test deployment uses `cli-test.json` beside it, which Terry makes by
copying `cli.json` and changing `url`. An agent MUST NOT read or copy either file's values.

`--cases <module>` also exists, for the selftest only. It defaults to `api/cases/index.ts`.

### What each tier does

- **`clock-free`** registers only the clock-free cases. It writes only projects named `zz acceptance
  <runId>`, never sends `needs_me`, never reports a Needs Terry card (a red card chimes and jumps Terry's
  phone), and ends by stopping any `zz acceptance` milestone still listed. The harness refuses anything
  else before it leaves (`api/guard.ts`), so a bad case fails and touches nothing.
- **`full`** registers every case. It starts by probing the test clock and stopping every milestone the
  deployment lists ([`contract/api.md`](../contract/api.md) section 9). A deployment that answers `400
  test_clock_disabled` to a timed request FAILS the run; it never skips.

Exit status is `node:test`'s: non-zero when any case fails.

## The live suite

```
npm run acceptance:live
```

The API suite never opens the page, and the browser suite in `ui/` answers the page's polls itself. The live
suite checks the join between them (localswim card #0093): the real command sends a report to a running service,
and the real page, open the whole time, polls that service and draws it. Nothing is intercepted and no clock is
faked. It follows one milestone: new, changed, asking for Terry in its own words and in the server's, done, stopped.
It takes about 40 seconds, most of it the page's 5 s poll, and CI's `check` job runs it after the browser suite.

The npm script starts the service from this checkout. Against a service that is already running:

```
node acceptance/live/run.ts --command node --command cli/swimcoach.ts --config <file>
```

| Flag                           | Meaning                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `--command <word>`             | The command under test, as for the [command suite](#command-acceptance-suite). It gets the same file with `--config`          |
| `--config <file>`              | As for the API suite. The page is loaded from its `url`, with its Access headers                                              |
| `--browser webkit` or `chrome` | WebKit when left out, as in the browser suite. The page is always the phone's                                                 |
| `--allow-remote`               | Allows a service that is not on this machine. Without it the suite refuses one before it starts the command or loads the page |

- **The suite turns a card red.** On Terry's board that sounds his iPad, so `--allow-remote` MUST NOT be given for
  the production board without his word.
- **It starts the command as the command suite does** (`cli/prepare.ts`, `cli/command.ts`): with a home folder of its own,
  after the same opening check, and with both output streams searched for the secret before an error can show them.
  Unless the opening check passes, it ends with exit 2, loads no page and runs no case. What that check shows, and
  what it cannot, is under "Safety" in the command suite's [Flags](#flags).
- Its one milestone is named `zz acceptance <runId>`, and it is stopped at the end, also when a case fails or
  Ctrl+C, SIGINT or SIGTERM ends the suite. A suite that is killed outright or gets a second signal can leave it,
  and so can a service that does not answer the stop. The suite reads only its own card and
  display, so other milestones MAY be on the board.
- `live/` uses the browser suite's own helpers to find things on the page, and adds no V1 element name of its own.

## The names on the page

The browser suite in `ui/` and the live suite find things on the page by ids, classes and structure, and watch
them through a few browser mechanisms. [`contract/page-hooks.md`](../contract/page-hooks.md) lists what
today's cases need of them, and V2's page MUST provide it. `ui/selftest/` fails when a string in either suite
names a class, an id, a custom property or an attribute that is not on the list.

- A case SHOULD look for what Terry sees instead: a text, a color, a position.
- A name the case does need MUST get a row in the list, in the same pull request.
- So MUST a tag, a parent, an order, an event or a replaced browser call, which the check cannot see. The list
  says what else it cannot see, and a reviewer MUST look for those.
- A string the check takes for a hook and that is not one MUST get an entry in `NOT_HOOK`, in
  `ui/selftest/hook-names.ts`.

## The reference renders

```
node acceptance/ui/reference.ts --local public
```

Draws every screen state on the iPhone and the iPad into `design/v1-reference/`, whose README says what they are and
how to compare V2 with them. It needs no service and asserts nothing about the look. `--config <file>` draws a
running service's page instead, and `--out <dir>` puts the files elsewhere, as V2 MUST.

## Files

| File               | Job                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `api/types.ts`     | The frozen case format. Written by the Lead; not edited here                                |
| `api/run.ts`       | Parses the flags, loads the config, registers the cases                                     |
| `api/config.ts`    | Reads the config file; errors name keys and paths, never values                             |
| `api/transport.ts` | The one HTTP request: Access headers, test clock header, `redirect: "manual"`               |
| `api/guard.ts`     | The clock-free tier's production rules                                                      |
| `api/harness.ts`   | `createHarness`: `report`, `stop`, `state`, `replay`, the opening reset and the cleanup     |
| `api/runner.ts`    | Turns cases into sequential `node:test` tests                                               |
| `api/schema.ts`    | `expectSchema` over `contract/schemas`, with Ajv (2020 dialect)                             |
| `api/compare.ts`   | `expectClose`: numbers within 1e-9, everything else exact                                   |
| `api/fixtures.ts`  | Loads `contract/fixtures/*.json`                                                            |
| `api/selftest/`    | Proves the harness against a local `node:http` stub. `npm run selftest --prefix acceptance` |
| `api/cases/`       | The cases themselves (MVP-09 B)                                                             |
| `live/`            | The live suite: `run.ts`, `live.ts` (the page), `cases.ts`, `selftest/`                     |
| `ui/selftest/`     | Holds the browser and live suites to the list of page hooks                                 |
| `selftest/`        | What the command and live suites refuse before their first case, proven on both             |

## Writing a case

A case is `{ id, title, tier, cites, run(h) }` ([`api/types.ts`](api/types.ts)). Notes the harness adds:

- `h.report`, `h.stop` and `h.state` take an optional `at` (epoch seconds), sent as `Swimcoach-Test-Now`.
  A `clock-free` run throws on any `at`.
- `h.state()` asserts `200`, `Cache-Control: no-store` and `state.schema.json`, then returns the body.
- `h.replay(fixture, project, milestone, startAt)` sends each sample at `startAt + at_hours * 3600` and
  returns the last time. Every time MUST stay within 7 days before the real time, so the Board's 14-day
  prune never reaches suite data.
- `h.expectClose(actual, expected, path)` walks the EXPECTED side's keys, so a state milestone with more
  keys than a fixture names still matches.
- In `clock-free`, a project name MUST start with `zz acceptance` (case-insensitive), so put any odd
  characters after the prefix. A case that needs `needs_me` or a Needs Terry card MUST be `timed`.
- Each case stops what it created in a `finally`.

## Not covered

The 14-day retention. It is an alarm on the real clock, and `contract/api.md` section 10 says MAY.

# Command acceptance suite

RFC 2119 keywords; the capitals are load-bearing. `cli/` runs the `swimcoach` command from outside and checks what
[`contract/cli.md`](../contract/cli.md) says an agent types, what is sent and what comes back (localswim #0092).
The command is given on the suite's command line, so V2 runs the suite unchanged, whatever language it is
written in.

## Run it on this machine

```
npm run acceptance:cli
```

It needs no deployment, no credential and no network, and takes about 20 seconds: 15 are the command's own
time-out, which passes while the other cases run. CI's required `check` job runs it after the API suite.

**On Windows**, from a checkout after `npm ci`, in cmd. This runs the command as agents do, through its `.cmd` file:

```bat
node tools\local-service\run.ts -- node acceptance\cli\run.ts --command bin\swimcoach.cmd
```

## Flags

| Flag               | Meaning                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--command <word>` | Required. The command under test, one word each time: `--command node --command cli/swimcoach.ts`. A word that names a file here is made absolute, because the suite runs the command from a folder of its own. A word that starts with a dash is written `--command=--word`. On Windows a `.cmd` file MUST be named with its extension |
| `--config <file>`  | Required. A running service's config file, in the CLI's shape                                                                                                                                                                                                                                                                           |
| `--allow-remote`   | Lets the suite write to a service that is not on this machine. Without it, any host but `127.0.0.1`, `::1` and `localhost` is refused before anything is sent                                                                                                                                                                           |

- **What it writes:** milestones of the project `zz acceptance <run>` on the real service, with no ask and no card in
  Needs Terry, so no card turns red. It ends by stopping every `zz acceptance` milestone still listed, as
  the API suite does, so two suites MUST NOT share a remote service at the same time.
- **Safety:** the default config path on Terry's laptop holds the real token, so every run of the command gets
  `HOME` and `USERPROFILE` in a temporary folder, removed at the end. A command could find the home folder some
  other way, so before any case the suite runs a `stop` for an untracked `zz acceptance` milestone three times:
  with that home empty and no `--config`, with a `--config` file that does not exist, and with a working config file in
  that home and no `--config`. The first two MUST exit 6, and the third MUST exit 0 and arrive at the stand-in service
  that file names. Otherwise the suite ends with exit 2 and runs no case. This shows that `stop` uses
  the config file in that home. It cannot show that a command never looks elsewhere as well, for example in `report`
  alone.
- **A command that hangs** is ended after 45 s, with whatever it started. So is one still running when the suite ends,
  also by Ctrl+C or SIGTERM. The suite stops its milestones on the service then too.
- **The command MUST accept an `http:` address** in its config file: the local service and the stand-ins have no TLS.
- **The secret** is looked for in both output streams of every run, not only in the cases about it.

## Files

| File               | Job                                                                                                               |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `cli/run.ts`       | Parses the flags and registers the cases                                                                          |
| `cli/prepare.ts`   | What comes before the first case, also for `live/`: the flags, the refusal of a remote service, the opening check |
| `cli/preflight.ts` | The opening check: the command takes its default config file from the suite's own home folder                     |
| `cli/types.ts`     | The case format, and what a case is given                                                                         |
| `cli/context.ts`   | One case's folders, config files and stand-in services                                                            |
| `cli/command.ts`   | Starts the command, or a shell that runs it, and searches its output for the secret                               |
| `cli/quote.ts`     | Quoting for a Windows batch file, proven in `cli/selftest/` against a model of cmd.exe                            |
| `cli/stub.ts`      | The stand-in service: refusals, redirects, broken answers, silence                                                |
| `cli/flags.ts`     | The report's flags, written out from the contract                                                                 |
| `cli/expect.ts`    | The output rules and the one request                                                                              |
| `cli/cases/`       | The cases, worst consequence first                                                                                |

## Not covered

- **Exit 1**, the command's own unexpected failure. Nothing an agent types or a server answers is meant to cause
  it, so no case can provoke it from outside.
- **What the contract leaves unsaid**, such as the words of a message beyond the rules in section 4.
- **The words of a parse error.** Section 1 says they are Commander's own. The suite checks the exit code and the flags
  an error names, not the sentence.
- **The time-out to the second:** 14 to 18 s pass.
- **That no environment variable is read.** A suite can only try names it guesses.
- **On Windows:** Git Bash, and PowerShell 7. The suite types into cmd and Windows PowerShell.
