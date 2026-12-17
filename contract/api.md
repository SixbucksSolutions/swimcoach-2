# swimcoach HTTP API

V1's HTTP contract, first written for the MVP by MVP-01 A on 2026-11-13. RFC 2119 keywords; the capitals are
load-bearing. V2 MUST reproduce everything in this document. The schemas in [`schemas/`](schemas/) are
its machine-checkable half: where the two disagree, this document wins, and the schema MUST be corrected
in the same commit.

The metric math is defined in [`docs/concept.md` section 4](../docs/concept.md), and section 6.3 below
writes it out as formulas, which also settle what that text leaves unsaid. This document says which inputs
feed that math and what the server returns. Since API 2026-12-15 those inputs count active work only (6.3).

## 1. Conventions

- **Base URL.** V1 serves `https://swimcoach.sixbuckssolutions.workers.dev`. V2 MAY use another
  host; every path below is relative to it.
- **Times** are Unix epoch seconds, UTC, as JSON numbers, with an optional fraction. Durations carry
  their unit in the field name (`_hours`, `_minutes`).
- **Request bodies** MUST be UTF-8 JSON with `Content-Type: application/json` (a `charset` parameter is
  allowed). The server MUST accept and ignore one leading UTF-8 byte order mark, because Windows
  PowerShell 5.1 writes one. The server MUST refuse a body over 16 KiB.
- **Responses** from `/api/*` and `/healthz` are UTF-8 JSON and MUST carry `Cache-Control: no-store`.
- **Errors.** Every error the Worker itself returns MUST have the body
  [`errorResponse`](schemas/report.schema.json) (section 8).
- **Query parameters** on any route MUST be ignored. In particular the prototype's `?since=` no longer
  filters anything (section 6.9).
- **Paths are exact.** No trailing-slash variants, no `/index.html` alias.

## 2. Authentication

**Every request to the host MUST be authenticated by Cloudflare Access.** No route is public,
`/healthz` included.

| Caller | How it authenticates |
| --- | --- |
| Terry's phone and browsers | An Access login session (the `CF_Authorization` cookie) |
| The swimcoach CLI | An Access service token, sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers ([`cli.md`](cli.md) section 5) |

- Access, in front of the Worker, turns either credential into a signed `Cf-Access-Jwt-Assertion` header.
- **The Worker MUST verify that header on every request,** and MUST answer `401 unauthenticated` when it is
  missing or fails any check. So a misconfigured Access policy fails closed. Every one of these MUST hold:
  - The signature verifies against the team's published keys
    (`https://<team domain>/cdn-cgi/access/certs`), and the algorithm is RS256. Any other is refused, `none`
    and the HMAC ones included.
  - `iss` is `https://<team domain>`, the team's own address.
  - `aud` contains the application's AUD tag.
  - `exp` is present and in the future, and `nbf`, when present, is not in the future.
  - The token names its caller: a non-empty `email` (a login), `common_name` (a service token, whose `sub` is
    empty) or `sub`.
- **A check that cannot be made is a failed check.** When the team domain or the AUD tag is missing, empty or
  malformed, or the keys cannot be fetched, every request MUST get `401`. The team domain is a bare lowercase
  host name, with no scheme, port, path or final dot.
- **V2 MUST cover each of these checks with tests of its own.** The acceptance suites cannot reach them:
  Access stands in front of the Worker and answers a bad credential before the Worker sees it.
- **Senders are trusted.** Any identity Access admits MAY read, report and stop. There is no
  per-sender or per-project authorization: Terry, 2026-11-13, an agent reports only because he told it
  to, and Access proves every sender is his.
- **Bodies are still validated for correctness** (section 4.2). Trust covers who may write, not whether
  a body makes sense.
- Requests without valid Access credentials normally never reach the Worker: Access redirects a
  browser to its login page and answers a bad service token with its own `403`, neither in this
  contract's JSON shape. **A client MUST treat any `401`, any `403`, and any redirect to the Access
  login host as an authentication failure.**

## 3. Routes

| Method | Path | Purpose | Section |
| --- | --- | --- | --- |
| `POST` | `/api/2026-12-15/report` | Store one complete status report; the first one for a (project, milestone) adds it | 4 |
| `POST` | `/api/2026-12-15/stop` | Stop tracking one (project, milestone) and delete its history | 5 |
| `GET` | `/api/2026-12-15/state` | Everything the page renders | 6 |
| `GET` | `/healthz` | Liveness: `200 {"ok": true}` | 7 |
| `GET` | `/` | The page (MVP-08) | 7 |

There is **no create route.** The first report adds a (project, milestone); `POST /api/2026-12-15/stop` removes it.
Any other method on these paths MUST get `405 method_not_allowed` with an `Allow` header.

**The page's own files are served too,** by `GET` only and behind Access like every other path (section 2): the
web app manifest, the stylesheets, the scripts and the icons. V1 serves them at `/manifest.webmanifest`,
`/css/*.css`, `/js/*.js` and `/icons/*.png`. They are part of the page, not of the API, so V2 MAY name them as it
likes, and a client other than the page MUST NOT depend on their names.

A path that has the form of a page file's name MUST answer any method but `GET` with `405 method_not_allowed` and
`Allow: GET`, also when there is no such file: the form of the path picks the route, and only a `GET` looks for
the file.

Any other path MUST get `404 not_found`, and so MUST a `GET` of a page file that does not exist.

### Versioning

Every API path carries the date of the API version it belongs to: `/api/2026-12-15/...`. Terry's rule,
2026-11-13, in his words: "non-API-breaking changes to fix defects behind endpoints do not require a
version rev. We do rev the date if we add, change behavior, or remove methods/endpoints."

- Adding, removing or changing the behavior of any method or endpoint MUST get a new date path. Only a
  defect fix that leaves the API unchanged MAY keep the current date.
- `/healthz` is unversioned: it reports liveness and is not part of the API.
- **Unversioned `/api/...` paths are not aliases.** `/api/report`, `/api/stop` and `/api/state`, and any
  date the server does not serve, MUST get `404 not_found`.
- V2 MUST serve the same dated paths.

**Version history.** The server serves only the current date; a retired date gets `404 not_found` like
any other unserved date.

| Date | Status | Change |
| --- | --- | --- |
| `2026-11-13` | Retired 2026-11-14 | The first API: report, stop, state |
| `2026-11-14` | Retired 2026-12-15 | A `silent` card's `color` is `gray`, not `yellow` (6.6; Terry: "that is a date rev for sure") |
| `2026-12-15` | Current | RTR, trend, pace, chance and `stalled` count active work only, on Terry's decisions of 2026-12-15 (`docs/concept.md` section 8, items 1 and 16): cards in Needs Terry are left out of RTR, time is active time, and the clock is read against the cap now in force (4.4, 6.2, 6.3, 6.9). `active_minutes_since_move` is new. No threshold changed |

## 4. `POST /api/2026-12-15/report`

### 4.1 Body

One JSON object matching [`report.schema.json`](schemas/report.schema.json). Example:
[`report.fga.json`](schemas/examples/report.fga.json).

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `agent` | `"codex"` or `"claude"` | Yes | Agent framework that sent it |
| `project` | string, 1-64 chars | Yes | Project name, for example `localswim V2`, `FGA` |
| `milestone` | string, 1-32 chars | Yes | Milestone or increment, for example `T06`, `M12` |
| `active_hours` | number, 0 to 168 | Yes | Total active time on the milestone so far. MAY exceed `cap_hours` |
| `cap_hours` | number, over 0, at most 168 | Yes | The milestone's maximum time |
| `lanes` | object | Yes | Story card count per lane: all five keys, integers 0 to 999 |
| `needs_me` | string, 1-200 chars | No | One sentence: what Terry must do. Omit it when there is none |

Lane keys, in board order: `ready_for_work`, `in_progress`, `needs_terry`, `ready_for_review`,
`completed`. **Finished** = `ready_for_review` + `completed`. **Total** = the sum of all five. Backlog and
Blocked are never reported and never appear anywhere in swimcoach.

Rules the schema enforces, stated here so V2 does not have to read JSON Schema to know them:

- **Every update is complete, never incremental.** A body missing any required field or any lane key
  MUST be refused. A missed report then costs only freshness, and a repeated one changes nothing.
- **Unknown fields MUST be refused**, at the top level and inside `lanes`. A misspelled `need_me` or a
  `backlog` lane fails loudly instead of being dropped.
- **A report carries no timestamp.** The server stamps the time it received the report (section 9 covers
  tests).
- **Names** (`project`, `milestone`, `needs_me`) MUST NOT start or end with whitespace and MUST NOT
  contain control characters, line breaks included. The server MUST NOT trim or repair them; it refuses
  them. Both sets are fixed lists of code points, so every engine gives the same verdict:
  - **Whitespace** is every Unicode `White_Space` code point plus U+FEFF, and nothing else: U+0009-U+000D,
    U+0020, U+0085, U+00A0, U+1680, U+2000-U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF.
    U+FEFF is in the set because it is what a pasted byte order mark leaves behind. A whitespace
    character that is not also in the next list MAY appear inside a name.
  - **Control characters and line breaks** are U+0000-U+001F, U+007F-U+009F, U+2028 and U+2029. They
    MUST NOT appear anywhere in a name.
  - An implementation MUST NOT check either set with a regex `\s` or `\S` class. Engines disagree on
    it: Python's `\s` leaves out U+FEFF, ECMA-262's includes it, and Go's is ASCII-only.
- `needs_me` MUST be omitted rather than sent as `""` or `null`.
- **One report per request.** A JSON array MUST be refused. The CLI sends one milestone at a time, and a
  single object needs no partial-failure rule.
- Lengths count Unicode code points, as JSON Schema's `maxLength` does.
- The 168-hour and 999-card ceilings exist to catch unit mistakes (minutes sent as hours, a whole board
  sent instead of one epic), not to limit real milestones.

### 4.2 Validation

The server MUST validate the whole body before changing anything, and on any failure MUST store nothing
and answer `400 invalid_report` with one `problems` entry per violation found (JSON Pointer `path` plus a
sentence). Example: [`error.invalid-report.json`](schemas/examples/error.invalid-report.json).

Checks run in this order, and the first failing step decides the response: authentication (`401`), path
and method (`404`, `405`), the test clock header (section 9), `Content-Type` (`415`), size (`413`), JSON
parse (`400 invalid_json`), then the schema (`400 invalid_report`).

### 4.3 Identity: which milestone a report belongs to

- **The key is the pair (`project`, `milestone`), compared ASCII case-insensitively**: `A` to `Z` match `a`
  to `z`, and every other character compares exactly. No Unicode case folding or normalization, so every
  implementation agrees. `FGA`/`M12` and `fga`/`m12` are one milestone.
- **The newest report's spelling is the display spelling.**
- A mistyped name makes a separate, stray milestone. That consequence is accepted (Terry, 2026-11-13);
  `POST /api/2026-12-15/stop` removes it.

### 4.4 What a report does

On a valid report, received at time `T` (section 9), the server MUST, as one atomic step:

1. **Add the milestone if it is not tracked**, with `first_report_at = T` and `last_move_at = T`. No
   confirmation, no separate create step. The response says `"added": true`.
2. **Replace the milestone's snapshot** with this report's fields, and set `updated_at = T`. The newest
   report always wins, even when `active_hours` went down: each report is the agent's complete picture.
3. **Set `last_move_at = T` when any of the five lane counts differs** from the previous snapshot. A
   change in hours alone is not a move. The server also keeps the report's `active_hours` at that moment,
   which `active_minutes_since_move` (6.2) is measured from.
4. **Start active time again when `active_hours` is lower than in the previous snapshot.** Some reporters
   restart a milestone's hours, and active time has to run forward. From then on the trend MUST NOT read
   any sample received before `T`, and `active_minutes_since_move` is measured from this report.
   `last_move_at` does not change, and the older samples stay stored and in `spark`.
5. **Store a sample** `(T, active_hours, finished, total, needs_terry)`, as the report gave them, unless
   one of these holds:
   - `active_hours` is 0, or every card is in `needs_terry`, or there are no cards: there is no RTR to
     sample, so none is stored (`"sample": "none"`). The trend keeps reading the samples before it.
   - **Duplicate:** the milestone's newest stored sample was received less than 60 seconds before `T`, the
     trend still reads it (step 4), and it has the same `active_hours`, `finished`, `total` and
     `needs_terry`. None is stored (`"sample": "duplicate"`). Codex and Claude can both work one project,
     and two agents reporting the same picture MUST NOT double the evidence the trend and chance math
     counts.
   - Otherwise `"sample": "stored"`. A report sent during a pause is stored like any other.

   Work and clock are not stored: the cap they are read against can change later (6.3).

Steps 2 to 4 happen for a duplicate too, so a heartbeat keeps the milestone fresh.

### 4.5 Response

`200` with [`reportResponse`](schemas/report.schema.json):
[`report.response.json`](schemas/examples/report.response.json). `received_at` is `T`; `project` and
`milestone` echo the stored spelling.

### 4.6 Rules for senders

These bind the agent that fills the report in, not the server; [`cli.md`](cli.md) repeats them.

- **Count only this milestone's epic.** The localswim board is cumulative; whole-board counts make RTR
  meaningless (`docs/concept.md` section 5, "Scope trap").
- **Decision D3.** A card goes in `needs_terry`, and `needs_me` is sent, only for a gate waiting on Terry
  himself: visual confirmation, Completed, cutover, a demo. An agent-owned gate (for example an Architect
  release) changes nothing, and a card sitting in Ready for review is not by itself a request.
- **Decision D2** counts tickets, not hours: a report carries no estimate (`docs/concept.md` section 8 item 11).

## 5. `POST /api/2026-12-15/stop`

The last step of a milestone's lifecycle (Terry, 2026-11-13): Terry approves the milestone, every card goes
to Completed, he tells the project's agent it is complete, and the agent stops tracking it.

- **Body:** [`stopRequest`](schemas/report.schema.json), `{"project": ..., "milestone": ...}`, with the
  same name rules and the same ASCII case-insensitive matching as a report. Example:
  [`stop.request.json`](schemas/examples/stop.request.json). A malformed body gets `400 invalid_stop`.
- **Effect:** the server MUST delete the milestone and its samples in one atomic step. It
  disappears from `GET /api/2026-12-15/state` at once.
- **Response:** `200` [`stopResponse`](schemas/report.schema.json), echoing the stored spelling.
- **Not tracked:** `404 not_tracked`, and nothing changes. The CLI reports this distinctly, so a mistyped
  stop does not look like success while the real card stays on the phone.
- **After a stop,** a new report for the same pair adds it again from scratch: `"added": true`, no
  history.
- Why `POST` with a body rather than `DELETE /api/projects/<name>` as in the prototype: names contain
  spaces and MAY contain `/`, and a body avoids every percent-encoding question across shells, proxies
  and languages.

## 6. `GET /api/2026-12-15/state`

`200` with [`state.schema.json`](schemas/state.schema.json). Every value is computed at the request's
`now` (section 9). Examples: one per mock scenario, `state.<scenario>.json` in
[`schemas/examples/`](schemas/examples/), plus [`state.empty.json`](schemas/examples/state.empty.json)
and [`state.small-blocks.json`](schemas/examples/state.small-blocks.json).

**The server computes every metric and every verdict, and the page SHOULD render from them rather than
recompute them.** That keeps one definition in one place, and it lets the black-box suite (MVP-09) check
RTR, trend, projection, chance, the call and the card color through HTTP alone.

### 6.1 Top level

| Field | Meaning |
| --- | --- |
| `now` | The server's clock for this request |
| `last_report_at` | Newest `updated_at` across tracked milestones; `null` when none |
| `feed` | The server's half of the health box (6.7) |
| `thresholds` | The rule constants in force (6.8) |
| `milestones` | One entry per tracked (project, milestone): one card and one project display each |

### 6.2 Per milestone: stored and counted

| Field | Meaning |
| --- | --- |
| `project`, `milestone`, `agent` | From the newest report. The page titles the card `project + " " + milestone`, for example "FGA T04" |
| `active_hours`, `cap_hours`, `lanes` | From the newest report |
| `needs_me` | The ask the page shows (6.4) |
| `first_report_at` | When the report that added it arrived |
| `updated_at` | When the newest report arrived |
| `last_move_at` | When a report last changed any lane count (section 4.4) |
| `active_minutes_since_move` | Active minutes (6.3) from the report that last changed a lane count, or whose hours last went down, to the newest report. It stands still between reports, below |
| `finished`, `total` | `ready_for_review + completed`, and the sum of all five lanes, Needs Terry included |
| `stale` | Not done, and `now - updated_at > stale_minutes`, in wall-clock time. The page's "Agent silent" warning |
| `stalled` | Not done, and `active_minutes_since_move > stall_minutes` |
| `mode`, `color`, `reason` | The card's display verdict (6.5, 6.6) |
| `metrics` | The metric math (6.3) |
| `spark` | The RTR timeline (6.9) |

"Done" in this document means `total > 0` and `finished == total`. The report has no `status` field, so
this is the only way a milestone is done. A milestone whose only unfinished cards wait on Terry is not
done: it is red (6.6).

**`active_minutes_since_move` stands still between reports,** because the server learns of active time only
from a report. It does not depend on `now`, and a consumer MUST NOT tick it forward by itself: time passing
is not known to be active time. A pause therefore never makes a milestone `stalled`.

### 6.3 `metrics`: the math, computed the same way whatever the card shows

**The math counts active work only** (Terry, 2026-12-15; `docs/concept.md` section 8, items 1 and 16).
Every value below, and every stored sample it reads, is read in these three ways:

- **Cards waiting on Terry are left out.** *Counted* cards are `total - lanes.needs_terry`; a sample's are
  its own `total - needs_terry`. `finished` is unaffected. The done rule, `mode` and the top-level
  `finished` and `total` still read all five lanes.
- **Time is active time.** A sample's place in time is its `active_hours`, not when it was received, so a
  pause changes nothing. `trend_minutes`, `min_history_minutes`, `stall_minutes` and `trend.minutes` are
  active minutes; `stale_minutes` alone is wall-clock. **Active times MUST be compared in whole seconds:**
  each `active_hours` times 3600, rounded to the nearest integer, then subtracted. Decimal hours are not
  exact in binary, so without this two implementations could disagree at exactly 45 minutes.
- **The clock is read against the cap now in force.** Every sample's clock is its `active_hours` divided by
  the newest report's `cap_hours`, so a raised cap does not turn the clock back.

Reports sent in one pause share one moment in active time. Each of their samples counts.

**The comparison sample,** which `trend` sets the newest against: of the samples at least `min_history_minutes`
older than the newest, the one closest to `trend_minutes` older; on a tie, the first received. A sample less than
`min_history_minutes` older MUST NOT be taken, even when it is closer to `trend_minutes`.

**The trend's formulas.** Subscript 1 is the newest sample and subscript 0 the comparison sample. For each,
`s` is its `active_hours` in whole seconds as above, `c` its clock (its `active_hours` over the newest report's
`cap_hours`), `d` its `finished`, `n` its counted cards, and `w = d / n` its work. Because `s1 - s0` is at least
`min_history_minutes`, `c1 > c0` whenever there is a trend.

| Field | Formula |
| --- | --- |
| `delta` | `w1 / c1 - w0 / c0`: the RTR now less the RTR then |
| `minutes` | `(s1 - s0) / 60`, rounded to the nearest whole minute. An exact half minute MUST round to the even minute: 58.5 gives 58, 59.5 and 60.5 give 60, 61.5 gives 62 |
| `pace` | `max(0, (w1 - w0) / (c1 - c0))` |
| `proj` | `w1 + pace × (1 - c1)` while `c1 < 1`; `null` from `c1 = 1` on |
| `finish` | `c1` when `w1 >= 1`; otherwise `c1 + (1 - w1) / pace` when `pace > 0`; otherwise `null` |
| `recent_done` | `max(0, d1 - d0)`: the tickets landed in the look-back, never below 0 |
| `to_go` | `n1 - d1` |

**The chance's formula.** With `k = recent_done`, `span = c1 - c0`, `n = to_go` and `left = 1 - c1`,
`chance_on_time` is:

- `1` when `n <= 0`;
- otherwise `0` when `left <= 0` (no time left) or `span <= 0` (the look-back used no clock, which cannot happen
  while there is a trend, because `c1 > c0`);
- otherwise, with `r = k + 0.5` and `p = span / (span + left)`, `1 - Σ NB(j)` over `j` from 0 to `n - 1`, where
  `NB(j) = Γ(r + j) / (Γ(r) × j!) × p^r × (1 - p)^j` is the negative binomial of `docs/concept.md` section 4.4.

| Field | Rule |
| --- | --- |
| `work` | `finished / counted`; `null` when no card is counted |
| `clock` | `active_hours / cap_hours`; MAY exceed 1 |
| `rtr` | `work / clock`; `null` when `work` is `null` or `clock` is 0 |
| `trend` | The trend's formulas above, over the milestone's samples read as above, field for field (`delta`, `minutes`, `pace`, `proj`, `finish`, `recent_done`, `to_go`); `null` while any "too early to call" gate of `docs/concept.md` section 4.6 fails |
| `too_early` | `true` exactly when `trend` is `null` |
| `trend_bin` | From `trend.delta` by the bins of `docs/concept.md` section 4.2: `sharp_up` (>= +0.20), `up` (>= +0.05), `sharp_down` (<= -0.20), `down` (<= -0.05), else `flat`. `null` when `trend` is |
| `projection_hours` | `trend.finish × cap_hours`: the active hours at which the last card lands. `null` when `trend` or `trend.finish` is |
| `chance_on_time` | The chance's formula above, from `docs/concept.md` section 4.4. `null` when `trend` is |
| `call` | From `chance_on_time` (section 4.5): `on_time` (>= 0.70), `running_late` (<= 0.30), else `toss_up`. `null` when `trend` is |

- The samples are all of the milestone's stored samples since its hours last went down (4.4 step 4), or from
  `first_report_at` on when they never did: no day boundary (6.9).
- `trend.to_go` leaves out the cards that waited on Terry at the newest sample. When every card waits, no
  sample is stored (4.4 step 5), so the trend still describes the last report that had one.
- **`work` is not `finished / total` while a card waits on Terry.** The page's Work bar shows all five lanes,
  `finished` of `total`, so the bar and RTR can disagree then (the architect's call, 2026-12-15, localswim #0086). The page MUST
  NOT explain the difference on screen.
- **Values MUST NOT be rounded** in `metrics`. Consumers compare with a tolerance.
- **`chance_on_time` at the limits.** When the negative binomial's success probability `p` rounds to
  exactly 0 in floating point, `chance_on_time` MUST be 1; when `1 - p` rounds to 0, it MUST be 0.
  These limits belong to the third case of the chance's formula above, and its first two cases come first: a
  `span <= 0` gives 0, not this limit's 1, though it cannot happen while there is a trend.
  These are the mathematical limits. The prototype raises `ValueError` there instead, so an
  implementation ported from it literally would fail at those points (MVP-04 B, PR #9 review).
- `metrics` ignores decision D1 on purpose. A one-story milestone still gets its math, so the golden
  fixtures (MVP-01 B) check one formula everywhere; D1 lives in `mode`, `color` and `reason`.

### 6.4 `needs_me`

The newest report's `needs_me` when it sent one. Otherwise, when `lanes.needs_terry > 0`, the server's
sentence `1 ticket in Needs Terry` or `N tickets in Needs Terry`. Otherwise `null`. Any non-null value
makes the card red, unless the milestone is done: done is the first row of 6.6, so a done milestone that still
carries an ask is `done`.

### 6.5 `mode`: decision D1

- `ratio` when `total >= min_stories_for_rtr` (3): the card shows RTR and its clock hand.
- `count_and_time` when `total < 3`: RTR is nearly binary, so the card shows no RTR and no clock hand,
  only "N of M done" and hours used of the cap.

### 6.6 `color` and `reason`: first match wins

| Order | `color` | `reason` | `ratio` mode | `count_and_time` mode |
| --- | --- | --- | --- | --- |
| 1 | `done` | `done` | Done | Done |
| 2 | `red` | `needs_terry` | `needs_me` is not `null` | Same |
| 3 | `gray` | `silent` | `stale` | Same |
| 4 | `yellow` | `running_late` | `call` is `running_late` | Does not apply |
| 5 | `yellow` | `over_budget` | Does not apply | `active_hours > cap_hours` |
| 6 | `yellow` | `stalled` | `stalled` | Does not apply |
| 7 | `yellow` | `toss_up` | `call` is `toss_up` | Does not apply |
| 8 | `gray` | `too_early` | `too_early` | Does not apply |
| 9 | `green` | `on_time` | Everything else | Does not apply |
| 10 | `green` | `under_budget` | Does not apply | Everything else |

- `ratio` mode reproduces `facts()` in the approved mock, minus its `status` field, which the report no
  longer has. Checked 2026-11-13: the mock-derived examples give the mock's own color for all 26 cards
  across its seven scenarios, the "Feed went stale" one included.
- `count_and_time` follows D1 as worded ("green while time is under budget, yellow once it runs over,
  red only for Needs Terry"), plus `silent` (gray). Stalled does not apply there: a one-story milestone has
  nothing to move for most of its life.
- Red is reserved for "Terry must act". Backlog and Blocked never appear.
- **Gray means "not enough FRESH data to signal green/yellow"** (Terry, 2026-11-14, at the MVP-08
  phone check). So a `silent` card is gray, like `too_early`: its numbers are older than 25 minutes
  and say nothing current. Until API 2026-11-14, `silent` was yellow; that change moved the date
  (Versioning, above). `silent` keeps its place at row 3, so it still outranks every yellow row.

The page's words for each reason: `done` "Done"; `silent` "Agent silent for 35m";
`running_late` "Running late"; `stalled` "No move in 52m of work", from
`active_minutes_since_move`; `toss_up` "Toss-up"; `too_early` "Too early to call"; `on_time` "On time". The words for `over_budget` and `under_budget` are
in the UX ledger (UX-273). A `needs_terry` card is always `red`, and the overview's GO TO KEYBOARD
slot lists red cards by title only, so the `needs_me` text shows only in the project display's "Go to
keyboard" flag. The display's hero shows the call: the words for the first row after `needs_terry`
that the milestone matches, as the mock's hero did.

### 6.7 `feed`: the health box

Computed at `now`, first match wins:

| `feed` | When |
| --- | --- |
| `no_data` | No milestone is tracked |
| `idle` | Every tracked milestone is done |
| `stale` | `now - last_report_at > stale_minutes` |
| `live` | Otherwise |

OFFLINE is not here: it means the page could not reach this route, so only the page can know it. Between
polls the page MAY age `last_report_at` itself with the same rule, as the mock does.

### 6.8 `thresholds`

| Field | Value | Used for |
| --- | --- | --- |
| `stale_minutes` | 25 | `stale`, `feed`, in wall-clock minutes |
| `stall_minutes` | 45 | `stalled`, in active minutes |
| `trend_minutes` | 60 | `trend`'s look-back, in active minutes |
| `min_history_minutes` | 45 | Too-early gate, in active minutes |
| `min_block_used` | 0.15 | Too-early gate |
| `min_stories_for_rtr` | 3 | `mode` (D1) |

Measured against 191 real milestones and kept (Terry, 2026-12-15; `docs/concept.md` section 8 item 2).
Changing one is a contract change: this table, the golden fixtures and the suite move together.

### 6.9 `spark`, ordering and the day boundary

- **`spark`** has one point `[round(ts), round(rtr, 4)]` per stored sample, oldest first. `ts` is when the
  sample was received, in wall-clock time, and `rtr` is the sample's RTR read as 6.3 says: against the cap
  now in force, without the cards that waited on Terry. Samples from before the hours last went down are
  included. With `n` samples and `step = max(1, floor(n / 80))`, it holds every `step`-th sample of the first `n - 1`,
  starting with the first, then the newest. So it never exceeds 159 points. Rounding ties MAY break
  either way; compare with a tolerance of 1 s and 0.0001.
- **`milestones` order:** by `project`, then `milestone`, each compared after ASCII lowercasing, then by
  code point for exact ties. The page MUST keep this order: a card never changes position, so a color
  change in a known spot is the signal (`docs/concept.md` section 3.2).
- **No day boundary.** A milestone is listed from its first report until it is stopped, and its trend
  uses all its samples since its hours last went down. The prototype's `?since=<local midnight>` cut both, which caused the midnight
  rollover defect (`docs/concept.md` section 11) and would contradict the lifecycle; it is gone.

### 6.10 What the mock read, and where it lives now

For MVP-08, which swaps the mock's `fetchState()` for this route:

| Mock field | State field |
| --- | --- |
| `d.projects` | `milestones` |
| `d.stale_minutes`, `d.stall_minutes`, `d.min_history_minutes`, `d.min_block_used` | `thresholds.*` |
| `d.now`, `d.last_report_at` | Same names |
| `p.project` | `project + " " + milestone` |
| `p.source` | `agent` |
| `p.hours_used`, `p.hours_alloc` | `active_hours`, `cap_hours` |
| `p.lanes` (named list), `done_lanes`, `attention_lanes`, `parked_lanes` | `lanes` (five fixed keys); done lanes are `ready_for_review` and `completed`, the attention lane is `needs_terry`, no lane is parked |
| `p.status === 'done'` | `color === 'done'` |
| `p.trend` | `metrics.trend` |
| `facts()`: `ratio`, `dir`, `call`, `chance`, `proj`, `margin`, `level`, `why` | `metrics.rtr`, `metrics.trend_bin`, `metrics.call`, `metrics.chance_on_time`, `metrics.trend.proj`, `cap_hours - metrics.projection_hours`, `color`, `reason` |
| `p.needs_me`, `p.stale`, `p.updated_at`, `p.last_move_at`, `p.spark` | Same names |
| `p.tldr`, `p.block_start`, `p.block_end`, `p.cards`, `d.events` | Gone: the report no longer carries them, and the page never showed events |

Lane labels on the page, from the localswim board: Ready For Work, In progress, Needs Terry, Ready for
review, Completed. Completed is new to the page: the mock's boards had no such lane.

## 7. `GET /healthz` and `GET /`

- `GET /healthz` MUST answer `200 {"ok": true}` when the Worker runs. It is authenticated like everything
  else.
- `GET /` serves the page. Its look and behavior are `docs/concept.md` sections 3 and 13,
  `docs/brand.md` and the UX ledger, not this document.

## 8. Errors

Every error body is [`errorResponse`](schemas/report.schema.json): `{"ok": false, "error": <code>,
"message": <sentence>}`, plus `problems` for the two `invalid_*` codes. Clients MUST branch on `error`,
never on `message`.

| Status | `error` | When |
| --- | --- | --- |
| 400 | `invalid_json` | The body is not UTF-8 JSON |
| 400 | `invalid_report` | The body breaks `report.schema.json`; nothing was stored |
| 400 | `invalid_stop` | The body breaks `stopRequest` |
| 400 | `test_clock_disabled` | A `Swimcoach-Test-Now` header reached a deployment without the test clock (section 9) |
| 400 | `invalid_test_clock` | The `Swimcoach-Test-Now` value is malformed |
| 401 | `unauthenticated` | No valid `Cf-Access-Jwt-Assertion` |
| 404 | `not_found` | Unknown path |
| 404 | `not_tracked` | `POST /api/2026-12-15/stop` for a milestone that is not tracked |
| 405 | `method_not_allowed` | Known path, wrong method; an `Allow` header lists the right one |
| 409 | `clock_went_backward` | A report's time is earlier than the milestone's `updated_at` (section 9) |
| 413 | `body_too_large` | Body over 16 KiB |
| 415 | `unsupported_media_type` | A write without `Content-Type: application/json` |
| 500 | `internal` | Anything else; the request MUST have changed nothing |

## 9. Time control for tests

**Decision: a per-request test clock header, honored only by a deployment that has the test clock
switched on.**

- **Header:** `Swimcoach-Test-Now: <epoch seconds>`, matching `^[0-9]{1,12}(\.[0-9]{1,6})?$`, for
  example `Swimcoach-Test-Now: 1794573043.25`.
- **On a test deployment,** the header's value replaces the server clock for that one request and for
  nothing else: it becomes `T` for a report (`received_at`, `updated_at`, the sample time) and `now` for
  `GET /api/2026-12-15/state` (`stale`, `stalled`, `feed`, retention). A request without the header uses the real
  clock.
- **On a production deployment,** any request carrying the header MUST get `400 test_clock_disabled`
  and MUST change nothing. A suite pointed at production by mistake then fails at its first request
  instead of writing history stamped at the wrong time.
- **Time MUST NOT run backward per milestone.** A report whose `T` is earlier than that milestone's
  `updated_at` MUST get `409 clock_went_backward` and change nothing. With the real clock this cannot
  happen in practice; with the header it catches a suite replaying samples out of order.
- **The switch MUST fail closed.** Exactly one specific value of the deployment's switch turns the test
  clock on, and the implementation MUST compare the switch to that one value exactly. An absent switch,
  an empty value and every other value (`false`, `0`, `off` and a padded copy of the enabling value
  included) MUST mean the production behavior: `400 test_clock_disabled`. The reason: a natural check
  such as `if (env.X)` treats the string `"false"` or `"0"` as on.
- **The production deployment's configuration MUST NOT define the switch at all,** so no value there can
  turn the test clock on.
- **The switch's name and its one enabling value are the implementation's business.** V1 uses a
  Worker variable that only a separate test Worker (MVP-09) defines. V2 MAY use another mechanism, and
  it MUST fail closed in the same way.

**Why this one.** It keeps the report free of timestamps, as the frozen vocabulary requires. It is
stateless: each request carries its own time, so there is no shared clock to set, reset or leave behind,
and a crashed run cannot strand the server in the past. The same build serves production and tests; one
setting differs. And V2 implements one header, so the black-box suite runs against it unchanged.

**Rejected:**

- **A timestamp in the report** (the prototype's `at`). The frozen vocabulary forbids it, and it lets any
  caller backdate history in production (`docs/concept.md` section 8 item 9).
- **A settable server clock** (`POST /api/test/clock`). Shared mutable state that every later request
  depends on, a route that must never exist in production, and a reset problem after a failed run.
- **Faking time inside the code** (an injected clock in unit tests). Not black-box: V2 could not reuse
  it, which is the whole point of MVP-09.

**Consequences for MVP-09 and MVP-12.**

- The timed cases (every golden fixture, staleness, stalls, the health states) MUST run against a test
  deployment. For V1 that is a second Worker with its own Durable Object, created with the local
  token (the CI token cannot create Workers; `docs/planning/RESUME.md` risk 3). It sits behind Access
  like everything else. A service that runs locally with the test clock on is a test deployment too.
- Against production the suite can run only its clock-free cases: authentication, validation, the
  lifecycle and the response shapes. Those still create milestones Terry's phone can see for a moment,
  so they MUST use an unmistakable project name and stop it at the end. The stories' "passes against
  production" means that subset; see [`README.md`](README.md), "For the Lead".
- A suite run MUST start by stopping every milestone the test deployment lists, through `POST /api/2026-12-15/stop`.
  That is the only reset, and it needs no special route.

## 10. Retention

- Samples older than 14 days, measured on the same clock as section 9, MAY be deleted. Trend
  and `spark` then use what remains.
- **Samples stored before API 2026-12-15 MUST stay readable.** They hold `work` and `clock` but neither the
  cap nor the cards waiting on Terry. Their active hours are `clock` times the cap now in force, which
  leaves three limits:
  - A cap raised before then makes those hours step down, which is read as 4.4 step 4: the milestone MAY be
    too early to call for up to 45 active minutes.
  - A cap lowered before then makes the hours from before it read too low, so a trend that reaches back to
    them MAY be wrong. `active_minutes_since_move` MUST NOT be more than the wall-clock minutes between that
    move and the newest report, so `stalled` MAY be wrong only when more than 45 of those have passed, and
    only until a lane next moves.
  - Cards waiting on Terry are known only since the last lane move, and count as work before it.

  For the trend, all three end when those samples leave the look-back. V2 starts with no such samples.
- **A tracked milestone is never removed automatically.** Only `POST /api/2026-12-15/stop` removes it.
