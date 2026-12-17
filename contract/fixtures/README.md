# Golden metric fixtures

RFC 2119 keywords; the capitals are load-bearing.

Each file here is one (project, milestone) as a series of timed reports, plus the metrics the
prototype computes after the newest report. V1's metrics module (`src/metrics/`), the API acceptance
suite (`acceptance/api/`) and V2 MUST all reproduce every `expected` value. The values were not typed by hand:
`contract/tools/make-fixtures.py` replays each series through the prototype's own code in
`reference/prototype/server.py` and writes what it returns.

**Since API 2026-12-15 the prototype's math is fed active work only** (Terry, 2026-12-15; `contract/api.md`
6.3): each sample is timed by its active hours, in whole seconds, its clock is read against the cap now in
force, cards in Needs Terry are left out, and nothing from before the hours last went down is read (api.md
4.4). The prototype does none of this, so the prototype's own board would show other numbers for a paused
project, a raised cap or a waiting card. Of the twelve fixtures from before, `keyboard` and `offline` changed,
because each has a card in Needs Terry; the other ten kept every value.

## Format

The format is frozen in `docs/planning/t1-interfaces.md`:

| Field | Meaning |
| --- | --- |
| `name` | The file name without `.json` |
| `description` | One sentence: which mock scenario and project, or which edge case |
| `cap_hours` | The `cap_hours` of the newest report: the cap now in force |
| `samples[]` | One report each, oldest first |
| `samples[].at_hours` | Wall-clock hours since the milestone's first report, so the first is `0.0`. Rounded to 4 places |
| `samples[].active_hours` | The report's `active_hours`. Rounded to 0.01 h, exactly as the mock posted it |
| `samples[].cap_hours` | That report's `cap_hours`. Present only where it differs from the top-level one |
| `samples[].lanes` | The report's `lanes`: all five frozen keys |
| `expected` | The metrics after the newest sample, below |

A replay MUST send each sample as one report, received at `at_hours` after the first. A test MUST
compare numbers with an absolute tolerance of `1e-9`, and MUST compare `null`, strings and booleans
exactly. `null` means the prototype produced no value.

### How the lanes reach the prototype

The prototype takes free-form lane names and classifies them with regexes. The generator sends the
frozen keys under these names, and the prototype's own regexes do the rest:

| Frozen key | Prototype name | Prototype treats it as |
| --- | --- | --- |
| `ready_for_work` | `Ready For Work` | Unfinished |
| `in_progress` | `In progress` | Unfinished |
| `needs_terry` | `Needs Terry` | Unfinished, and an attention lane (`ATTN_RE`): the card goes red |
| `ready_for_review` | `Ready for review` | Finished (`DONE_RE`) |
| `completed` | `Completed` | Finished (`DONE_RE`) |

So finished = `ready_for_review` + `completed`, and total = all five. For the metrics the generator sends
`needs_terry` as 0, which leaves those cards out of the total the prototype divides by; the card's
`finished`, `total`, `mode` and `color` still read all five lanes. No frozen lane matches the
prototype's parked lanes (`PARK_RE`: Backlog, Blocked), so the prototype itself leaves nothing out. The mock's
Backlog and Blocked counts are dropped; the prototype left them out of every metric anyway.

## Expected keys

The generator runs each report through `normalize()` (with `hours.used` = `active_hours` and
`hours.allocated` = the top-level `cap_hours`), keeps a sample whenever `progress()` returns one, as
`ingest()` does, and then calls `trend_of()` on the samples since the hours last went down. The prototype keeps the trend bins
and the call in its page, `reference/prototype/static/index.html`, which Python cannot call. The
generator restates those two rules and cites the page's lines.

**`mode`, `color` and `reason` follow Terry's decision D1** (`docs/planning/mvp-stories.md`), as
`contract/api.md` sections 6.5 and 6.6 state it, and not the prototype's page: a milestone with fewer
than 3 stories is green while under budget, yellow once over it, and red only for Needs Terry. D1
outranks the prototype. **The metric keys stay the prototype's math**, D1 or not, as api.md 6.3
requires.

### The frozen keys

| Key | Value | Defined by |
| --- | --- | --- |
| `rtr` | `work / clock` for the newest report; `null` when no card is left to count or clock is 0 | `contract/api.md` 6.3, `rtr` |
| `trend_bin` | `sharp_up`, `up`, `flat`, `down`, `sharp_down`; `null` while too early | `contract/api.md` 6.3, `trend_bin`, from the trend's `delta` |
| `projection_hours` | Active hours at which the last story lands: `finish * cap_hours`; `null` when the recent pace is 0 ("No progress") | `contract/api.md` 6.3, `projection_hours`, from the trend's `finish` |
| `chance_on_time` | Chance every story lands within the cap, 0 to 1 | `contract/api.md` 6.3, the chance's formula |
| `call` | `on_time` (chance >= 0.7), `toss_up`, or `running_late` (chance <= 0.3); `null` while too early | `contract/api.md` 6.3, `call` |
| `too_early` | `true` exactly when there is no trend | `contract/api.md` 6.3, `too_early` |

### Keys this generator added

The interfaces document allows extra `expected` keys that the prototype computes. These are all of
them. Their names match MVP-01 A's draft `contract/schemas/state.schema.json` (`metrics` and the
milestone's `finished`, `total`, `stalled`, `mode`, `color` and `reason`):

| Key | Value | Defined by |
| --- | --- | --- |
| `work`, `clock` | The newest report's share of the counted stories finished (`null` when none is counted), and share of the cap used | `contract/api.md` 6.3 |
| `finished`, `total` | The newest report's counts over all five lanes | api.md 6.2 |
| `trend` | The trend's formulas, without the chance (that is `chance_on_time`): `delta`, `minutes`, `pace`, `proj`, `finish`, `recent_done`, `to_go`; `null` while too early | `contract/api.md` 6.3 |
| `stalled` | No lane count changed in 45 active minutes, measured at the newest report | `contract/api.md` 6.2 |
| `mode` | `ratio` when total >= 3, else `count_and_time` | api.md 6.5 (D1) |
| `color` | Card color: `done`, `red`, `yellow`, `gray` or `green` | api.md 6.6 (D1 included) |
| `reason` | Which row of api.md 6.6's table matched first | api.md 6.6 (D1 included) |

Three of these need a clock, and the format carries none. `stalled`, `color` and `reason` are measured
with "now" equal to the newest report's arrival, so they never reflect a silent agent.

The metric keys do not change when a milestone finishes; only `color` and `reason` do. The trend's formulas keep
giving a trend after the last story lands, so `alldone` carries `sharp_up`, a chance of 1.0 and
`on_time`, with `color` `done`. The prototype's page hides all of that once a milestone is done.

## The scenarios

The mock's eight scenarios (`mocks/index.html`, `ORDER`) each hold several projects, and a fixture
holds one. Each mock fixture is the one project in that scenario that carries the scenario's point,
with the exact inputs `mocks/tools/make-scenarios.py` gives it. Before writing these, every one of the
mock's 20 project series was replayed and matched the trend embedded in `mocks/index.html` (delta,
pace, projection, finish, chance) within `1e-9`.

| File | Source | RTR | Trend | Chance | Call | Color |
| --- | --- | --- | --- | --- | --- | --- |
| `afternoon` | Mock: mobile-onboarding | 0.46 | down | 2.0% | running_late | yellow |
| `allgreen` | Mock: FGA T04 | 1.25 | sharp_up | 87.5% | on_time | green |
| `keyboard` | Mock: localswim v2, a card in Needs Terry | 1.33 | sharp_up | 91.2% | on_time | red |
| `silent` | Mock: mobile-onboarding | 0.89 | sharp_up | 51.1% | toss_up | yellow |
| `morning` | Mock: FGA T05, too early | 1.14 | null | null | null | gray |
| `stale` | Mock: docs-site, from the afternoon | 1.00 | sharp_down | 38.1% | toss_up | yellow |
| `offline` | Mock: search-index, from the afternoon | 0.27 | sharp_down | 0.1% | running_late | red |
| `alldone` | Mock: FGA T04, finished | 3.01 | sharp_up | 100% | on_time | done |
| `one-story` | Edge: 1 story, unfinished at 2h10m of 4h | 0.00 | flat | 40.6% | toss_up | green (D1, `under_budget`) |
| `zero-progress` | Edge: 6 stories, none finished at 2h10m of 4h | 0.00 | flat | 2.5% | running_late | yellow |
| `over-cap` | Edge: 2h cap, 2h50m used, 4 of 5 done | 0.57 | down | 0.0% | running_late | yellow |
| `midnight-rollover` | Edge: 22:40 to 00:20 UTC | 1.25 | down | 73.4% | on_time | green |
| `paused` | `allgreen`, then a three-hour pause with a report every 10 minutes | 1.25 | sharp_up | 87.5% | on_time | green |
| `resumed` | `paused`, then 10 more minutes of work | 1.14 | flat | 70.4% | on_time | green |
| `pause-in-look-back` | Edge: the look-back lands on a pause with a card finished in it | 1.43 | sharp_down | 82.9% | on_time | green |
| `raised-cap` | Edge: the cap goes from 2h to 4h for the last two reports | 1.37 | sharp_up | 89.2% | on_time | green |
| `restarted` | Edge: the hours start again after 2h | 1.99 | null | null | null | gray |
| `only-terry-left` | Edge: 5 of 6 finished, the last waits on Terry | 2.00 | sharp_up | 100% | on_time | red, not done |
| `all-waiting` | Edge: every card waits on Terry at the newest report, none finished | null | flat | 6.0% | running_late | red |
| `small-at-cap` | Verdict: 2 stories at exactly the 2h cap | 0.50 | null | null | null | green (D1, `under_budget`) |
| `small-over-cap` | Verdict: 2 stories at 2.01h of 2h | 0.50 | sharp_up | 0.0% | running_late | yellow (D1, `over_budget`) |
| `stalled` | Verdict: stalled, and nothing else wrong | 2.19 | sharp_up | 99.0% | on_time | yellow (`stalled`) |
| `stalled-toss-up` | Verdict: stalled and a toss-up | 0.55 | sharp_up | 52.2% | toss_up | yellow (`stalled`) |
| `stalled-too-early` | Verdict: stalled and too early to call | 0.00 | null | null | null | yellow (`stalled`) |
| `chance-under-30` | Cutoff: chance just under 30% | 0.61 | flat | 29.7% | running_late | yellow |
| `chance-over-30` | Cutoff: chance just over 30% | 0.65 | flat | 30.6% | toss_up | yellow |
| `chance-under-70` | Cutoff: chance just under 70% | 1.20 | flat | 69.6% | toss_up | yellow |
| `trend-just-up` | Cutoff: RTR up by 0.054 | 0.74 | up | 42.2% | toss_up | yellow |
| `trend-almost-sharp-up` | Cutoff: RTR up by 0.196 | 1.22 | up | 87.8% | on_time | green |
| `trend-almost-down` | Cutoff: RTR down by 0.048 | 0.47 | flat | 9.1% | running_late | yellow |
| `trend-just-down` | Cutoff: RTR down by 0.053 | 0.80 | down | 38.8% | toss_up | yellow |
| `trend-almost-sharp-down` | Cutoff: RTR down by 0.196 | 0.83 | down | 32.1% | toss_up | yellow |
| `block-under-15` | Gate: 14.3% of the block used, history and samples enough | 2.33 | null | null | null | gray |
| `block-over-15` | Gate: the same series, 15.4% of the block used | 2.17 | sharp_up | 93.3% | on_time | green |
| `three-samples` | Gate: 3 samples from the comparison sample on, history and block enough | 1.00 | null | null | null | gray |
| `four-samples` | Gate: the same series with one more report, so 4 samples | 1.00 | sharp_up | 70.4% | on_time | green |
| `history-under-45` | Gate: the oldest of 6 samples is 44.4 active minutes old, samples and block enough | 1.61 | null | null | null | gray |
| `history-over-45` | Gate: the same series with its last report later, 46.2 minutes | 1.57 | sharp_up | 95.7% | on_time | green |
| `closest-under-45` | Comparison sample: the closest to 60 minutes is 43.8 back, so the one 79.8 back is taken | 1.25 | sharp_up | 86.9% | on_time | green |

**Every value of `paused` MUST equal `allgreen`'s.** The generator refuses to write the fixtures otherwise:
it is Terry's "agent work shouldn't get punished because I took a nap" as a test. In `pause-in-look-back`
the pause's reports share one moment in active time, all equally close to the look-back, and the first
received is the comparison sample. In `all-waiting` the newest report stores no sample, so the trend is that
of the samples before it while `rtr` and `work` are `null`.

**Cutoffs.** Each cutoff has a fixture close by on both sides, so an implementation with a wrong one fails, and
none on it, where floating point may differ:

| Cutoff | Just below | Just above |
| --- | --- | --- |
| Chance 0.30 | `chance-under-30`, 0.2973 | `chance-over-30`, 0.3063 |
| Chance 0.70 | `chance-under-70`, 0.6959 | `resumed` and `four-samples`, 0.7042 |
| Trend -0.20 | `offline`, -0.2087 | `trend-almost-sharp-down`, -0.1961 |
| Trend -0.05 | `trend-just-down`, -0.0529 | `trend-almost-down`, -0.0480 |
| Trend +0.05 | `chance-over-30`, +0.0469 | `trend-just-up`, +0.0536 |
| Trend +0.20 | `trend-almost-sharp-up`, +0.1959 | `silent`, +0.2222 |
| Block used 0.15 | `block-under-15`, 0.1429 | `block-over-15`, 0.1538 |
| 4 samples | `three-samples`, 3 | `four-samples`, 4 |
| History 45 minutes | `history-under-45`, 44.4 | `history-over-45`, 46.2 |

**The comparison sample.** `closest-under-45` has samples 43.8 and 79.8 active minutes back and none between. The
first is closer to 60, but it is under 45, so `contract/api.md` 6.3 takes the second. An implementation that
takes the closest sample to 60 and skips the 45-minute rule gets sharp down, 57.1% and a toss-up instead.

The `silent`, `stale` and `offline` scenarios differ from the others by time passing after the last
report, or by the page losing the board. The frozen format has no "now", so those fixtures carry only
the metrics, which the page shows unchanged. A later format MAY add a top-level `now_hours` to cover
staleness; that is the Lead's call, because the format is frozen.

`midnight-rollover` crosses 00:00 UTC at `at_hours` 1.3333, and its comparison sample (60 minutes back)
is from before midnight. **MVP-09 MUST replay this fixture with the first report at 22:40:00 UTC**, set
through the `Swimcoach-Test-Now` header (`contract/api.md` section 9), so the series crosses 00:00 UTC.
The contract has no local time and a Worker's clock is UTC, so naming the instant is what stops an
implementation that wrongly cuts at UTC midnight from passing. **MVP-09 SHOULD replay it a second time
with the first report at 22:40 in the phone's time zone**, which catches a cut at the phone's midnight.

## Regenerate

```
uv run --no-project python contract/tools/make-fixtures.py
uv run --no-project python contract/tools/make-fixtures.py --check
```

The first writes every fixture. The second writes nothing and exits 1, naming each file that differs
from what the prototype computes now. The inputs live in `SPECS` in the generator; a new fixture is a
new `Spec`.

The generator pins the prototype's tunables to their defaults (trend window 60 minutes, history 45
minutes, block used 15%, stall 45 minutes) and exits if they differ. It also refuses any fixture whose
verdict sits within `1e-6` of a threshold (a trend-bin edge, a call edge, the block-used gate), or
whose samples sit within one second of the history gate or tie for the comparison sample, unless they tie
because they share one active time. A value on an edge would flip between two correct implementations on
floating-point noise alone.

## Open for Terry

Where the prototype and `docs/concept.md` disagree and Terry has not decided, the fixture keeps the
prototype's value. D1 is decided, so it is not here: see "Expected keys".

1. **Midnight rollover (concept.md section 11): decided.** There is no day boundary (`contract/api.md` 6.9),
   so this fixture keeps its value. What was open: the prototype's page fetches samples since local
   midnight, so it would show `midnight-rollover` as too early to call (3 samples, 20 minutes of
   history). The concept lists that as a defect. The trend's formulas (`contract/api.md` 6.3) have no day boundary, so the
   fixture expects the full-series value: `on_time`.
2. **Needs Terry against RTR: decided.** Terry, 2026-12-15: "Leave them out". `keyboard` and `offline`
   changed with it (API 2026-12-15).
3. **"At least 4 samples lie in that span" (concept.md section 4.6): settled by V1.** The concept now says
   what the prototype and V1 do. The prototype counts the samples
   from the comparison sample (of those at least 45 minutes back, the one closest to 60) through the
   newest, both included, not the samples in the 45-minute history span. The concept's old wording allowed either reading.
   `four-samples` holds the prototype's: it has only 3 samples in the 45 minutes.
4. **No time span gives no chance (concept.md section 4.4).** The concept says only that no time left
   gives 0. The chance's formula (`contract/api.md` 6.3) also gives 0 when the clock did not move over the look-back. No
   fixture hits this.
5. **Almost every arrow is sharp: decided.** The bins were measured on 191 real milestones and Terry kept
   them (2026-12-15; `docs/planning/v0.08-metrics-data.md`).

## Notes for the Lead

- **`call` is one of the concept's calls, not a color.** The frozen example shows `"call": "green"`
  beside a 50% chance, which section 4.5 makes a toss-up. The fixtures use `on_time`, `toss_up` and
  `running_late` (the prototype's `on`, `toss`, `late`), `null` while too early, and put the color in
  the added `color` key. This matches A's draft schema.
- **Two definitions follow A's draft schema rather than the prototype's page.** The page sets "too
  early" only when RTR exists, and nulls the call once a milestone is done. A defines `too_early` as
  exactly "no trend", and computes the metrics whatever the card shows. The fixtures follow A. Only
  `alldone` sees a difference (`call` is `on_time`, where the page shows none); no fixture has a total
  of 0, where the two `too_early` rules part.
- **`projection_hours` is the landing point in active hours**, `finish * cap_hours`, as in A's draft.
  The margin the phone shows is `cap_hours - projection_hours`.

## What survives into V2

All of this directory survives: the fixtures are the metric contract. V2 MUST pass every fixture
unchanged. The generator survives as the record of where the numbers came from; V2 needs it only to
add a fixture while the prototype is still the reference.
