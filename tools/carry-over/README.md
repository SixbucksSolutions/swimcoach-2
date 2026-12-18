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
  Trends, charts, `first_report_at`, staleness and stalls start again at the carry-over.
- **It refuses a target that already holds a milestone**, sends nothing, and exits 1. `--skip-existing` sends only
  the milestones the target does not hold, compared as `api.md` 4.3 compares them, and keeps the target's.
- **Before each report it reads the target's state again**, and skips a milestone that reached the target while it
  ran: an agent's report to 2.0 is newer than 1.0's. A report that reaches the target between that read and the
  send is still overwritten; the window is one request long.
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

Turn 8 SHOULD run it with `--dry-run` first, then without, at once after the deploy, with 1.0's state read from the
version that was live before it. Nothing on the EC2 host MAY reach production: the keeper runs it on Terry's laptop.

## Its proof

- **`carry.test.ts`** runs in CI: two stand-in services on 127.0.0.1, each with its own token.
- **`prove-v1.ts`** runs only on a host with a checkout of 1.0 and its npm packages, because it starts two of 1.0's
  local services through 1.0's `tools/local-service/run.ts`:

```sh
node tools/carry-over/prove-v1.ts --v1 /home/ubuntu/swimcoach
```

The source has the test clock on, so its 13 milestones have histories and show every verdict; the target has it off,
as production does. It checks the dry run, the carry-over, every carried field, the verdict 2.0 MUST show for each
milestone after the swap, the refusal of a second run, and `--skip-existing` keeping an agent's newer report.
