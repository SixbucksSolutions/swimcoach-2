# The carry-over

RFC 2119 keywords; the capitals are load-bearing.

Turn 8's swap deploys 2.0 over 1.0 with a new, empty `Board` object, so each card's last report is read from 1.0 and
sent to 2.0 (2.0's plan, section 4, item 3; `docs/design.md`, section 2.9). This folder does that, as a client of
`contract/api.md` and nothing else.

```text
node tools/carry-over/run.ts --from <config> --to <config> [--dry-run] [--skip-existing]
```

- **`--from` and `--to` are config files of `contract/cli.md` section 5**, read through `readConfig` of
  `shared/config.ts`. Each file's token is sent only to its own `url`. The two MUST name different services.
- **For each milestone of the source's state it sends one report**: `agent`, `project`, `milestone`,
  `active_hours`, `cap_hours` and `lanes` as they are, and `needs_me` unless it is `null` or equals the sentence the
  target makes again by itself from `needs_terry` (`api.md` 6.4). So every card, ask and finished milestone arrives.
  A report carries no time, so what the target counts from its own clock starts again: "What changes at the swap",
  below.
- **It refuses a target that already holds a milestone**, sends nothing, and exits 1. `--skip-existing` sends only
  the milestones the target does not hold, compared as `api.md` 4.3 compares them, and keeps the target's.
- **Before each report it reads the target's state again**, and skips a milestone that reached the target while it
  ran: an agent's report to 2.0 is newer than 1.0's. A report that reaches the target between that read and the
  send is still overwritten; the window is one request long.
- **A stop sent to the target before the carry-over reaches that milestone is undone.** The stop gets `404
  not_tracked`, because the milestone is not there yet, and the carry-over then adds it, in that run and in any
  `--skip-existing` run after it.
- **`--dry-run`** reads both states and prints every body it would send, and sends nothing.
- **It says exactly what it sent:** one `Sending` line with the body, as JSON, before each request, and one `Sent`
  line with the target's answer after it. It never prints a secret, and never sends the test clock's header.
- **It stops at the first report the target refuses**, and says how many it sent, skipped and did not try.

| Exit | Means |
| --- | --- |
| 0 | Every report it meant to send was accepted, or the dry run read both services |
| 1 | A service refused, could not be reached or did not answer a state body, or the target already held a milestone |
| 2 | The command line or a config file cannot be used, or the two files name one service |

## At the swap

**1.0 and 2.0 answer at one address, so once 2.0 is deployed 1.0's board cannot be read.** Turn 8 MUST carry in two
hops, on Terry's laptop, run by the keeper. Nothing on the EC2 host MAY reach production.

1. **Before the deploy, hop 1:** start a local 1.0 service on the laptop from 1.0's checkout, with the test clock
   off and no command (`node tools/local-service/run.ts`), and keep it running. Carry from production's 1.0 to it,
   `--dry-run` first: `--from` is the production config file, `--to` the one its `Ready.` line names.
2. **Deploy 2.0.**
3. **After the deploy, hop 2:** carry from that local service to production's 2.0, `--dry-run` first, at once, and
   always with `--skip-existing`: an agent MAY have reported to 2.0 since the deploy, and the card it reported is
   skipped and its newer report kept. Then stop the local service with SIGTERM. Its board and its config file go
   with it, so hop 2 MUST have exited 0 first.

- **A report or a stop sent to 1.0 between hop 1 and the deploy is lost.** 2.0 gets the report hop 1 read, and a
  stopped milestone comes back on 2.0. The agent's next report puts a lost report right; a lost stop MUST be sent
  again. Agents MAY keep reporting through the swap (Terry, 2026-12-18: "I am the only user so it isn't
  disruptive"), so the time from hop 1 to hop 2 SHOULD be short instead. `docs/proofs/swap-production.md`, step 5,
  says what a report or a stop in that gap costs.
- **Hop 2 sends what hop 1 read.** The proof shows two hops give each milestone the same fields and verdict as one.

## The record and the read-back

```text
node tools/carry-over/record.ts save --config <file> --out <file>
node tools/carry-over/record.ts compare <before> <after>
```

- **`save`** reads one service's state through a config file, as the carry-over does, and writes the body it answered
  to a new file, byte for byte. It refuses a file that is there already. It prints the count of milestones, the
  newest report's time and the service's `now`, and never the address or the token.
- **`compare`** reads two saved state bodies and prints a `Missing:`, `Extra:` or `Differs:` line for each milestone
  that is not the same in both, by every field the carry-over keeps (below), then the newest report's time in each,
  a count, and `Match` or `No match`. It exits 0 on a match, 1 otherwise, and 2 when a file cannot be used.
- **A report that changes no kept field still moves the newest report's time**, so a check that nothing reached a
  service MUST read both lines: `Match` and `Newest report: the same`.
- The production runbook, [`docs/proofs/swap-production.md`](../../docs/proofs/swap-production.md), uses both at every
  hop. `snapshot.test.ts` is their test.

## What changes at the swap

A report carries no time, so the target stamps every carried milestone with the time it arrived. **These are the
same after the carry-over:** `project` and `milestone` as spelled, `agent`, `active_hours`, `cap_hours`, `lanes`,
`needs_me`, `finished`, `total`, `mode`, `metrics.work`, `metrics.clock`, `metrics.rtr`, and the order. **These
start again, for every milestone:**

| Field | After the carry-over |
| --- | --- |
| `first_report_at`, `updated_at`, `last_move_at` | The time the carry-over's report arrived |
| `active_minutes_since_move` | 0 |
| `stale` | `false` until 25 minutes pass with no report, so a silent card is not silent |
| `stalled` | `false` |
| `spark` | One point, or none when the report stores no sample |
| `metrics.trend`, `trend_bin`, `projection_hours`, `chance_on_time`, `call` | `null`, and `too_early` is `true`, until `docs/concept.md` 4.6's gates pass again: 45 active minutes, 4 samples and 15% of the block |

**So the verdicts change:**

| Before, in 1.0 | After, in 2.0 |
| --- | --- |
| `done` | `done`, unchanged |
| `red`, `needs_terry` | `red`, `needs_terry`, unchanged |
| `ratio` mode: `on_time`, `running_late`, `toss_up`, `stalled`, `silent` or `too_early` | `gray`, `too_early` |
| `count_and_time` mode: `silent` | `green`, `under_budget`, or `yellow`, `over_budget`, from the hours: gray turns to a color |
| `count_and_time` mode: `under_budget` or `over_budget` | Unchanged |

**At the top level,** `last_report_at` is the carry-over's time, and so `feed` reads `live` where 1.0's read
`stale`. `idle` and `no_data` are unchanged.

## Its proof

- **`carry.test.ts`** runs in CI: two stand-in services on 127.0.0.1, each with its own token.
- **`prove-v1.ts`** runs only on a host with a checkout of 1.0 and its npm packages, because it starts three of
  1.0's local services through 1.0's `tools/local-service/run.ts`:

```sh
node tools/carry-over/prove-v1.ts --v1 /home/ubuntu/swimcoach
```

The source has the test clock on, so its 14 milestones have histories and show every verdict but `toss_up`. The
other two have it off, as production and the keeper's local service do. It checks the dry run, the carry-over, every
field above, the verdict 2.0 MUST show for each milestone, hop 2 from the target to the third service with the same
fields and verdicts as one hop, the refusal of a second run, and `--skip-existing` keeping an agent's newer report.
