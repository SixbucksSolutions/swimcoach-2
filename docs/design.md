# The design of swimcoach 2.0

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 for localswim #0117, `E2.0-T01-S02: The design`,** before any of 2.0's code exists. The plan is
> [`2.0-plan.md`](https://github.com/SixbucksSolutions/swimcoach/blob/main/docs/planning/2.0-plan.md) in 1.0's
> repository, and its brief is `docs/vision-2.0.md` there. Written from the contract, the UX ledger's live rows, the
> suites, `docs/concept.md` and `docs/brand.md`, and from no line of 1.0's source.

**2.0 is a strict drop-in for 1.0.** This design adds nothing 1.0 does not do. Where it names a mechanism 1.0's documents
do not, such as a module, a file or a type, that is how 2.0 is built, never something Terry, an agent or a suite can see.

## 1. How to read this

- **[Section 2](#2-the-parts) is the parts:** what each one knows, what it MUST NOT know, which card builds it, and its
  interface, frozen as TypeScript. Turn 2's cards build parts alone and at once, so they meet only at these interfaces.
- **[Section 3](#3-one-home-for-every-rule) is one home for every rule** that more than one part touches.
- **[Section 4](#4-the-repository-the-build-and-the-tests) is the repository's layout, the build and the tests.**
- **[Section 5](#5-where-21s-push-would-go) is where 2.1's push would go**, and nothing of it is built.
- **[Section 6](#6-the-map) maps every section of the contract and every live ledger row to exactly one part.**
  `node tools/design-map/check.ts` checks that map against the contract and the ledger.

**The words used here.** A *part* is a folder of code with one owner card and one interface. A *frozen* block is
TypeScript this document fixes; [Frozen interfaces](#frozen-interfaces) says how a card copies it. *The page* is what
`GET /` serves; *the server* is the Worker and its Durable Object; *the command* is `swimcoach`. Screen parts have the
names of `docs/concept.md` section 2.

### Frozen interfaces

Every block of TypeScript in section 2 is frozen. Its first line names its file and says which of two kinds it is.

- **A shared file** (`shared/contract.ts`, `shared/config.ts`, `server/records.ts`, `page/frame/api.ts`) is the whole
  file. It MUST be copied byte for byte by whichever card first needs it, and nothing is added to it. Two cards that
  add the same file with the same bytes merge without a conflict, so turn 2's cards need not wait for one another.
- **A face** (every other block) is the only file of a part that another part MAY import. Its types, interfaces
  and constants MUST be copied as they are. Each `declare` line is a signature: the part MUST export that name from its
  face with exactly that type, and writes the body where it likes in its own folder. Only the part's own card writes
  its face, except that T02-S06 writes a stub of each later page part's face (section 2.1).
- **One other file of a part MAY be imported:** `store`'s `server/store/sql-durable.ts`, the adapter over a Durable
  Object's SQLite, by `api`'s `Board` object alone (sections 2.5 and 2.6).
- **A card MUST NOT change a frozen block.** A card that finds one wrong stops and tells the architect, who changes
  this document first; every card that copied the block then copies it again.
- **Everything not frozen is the owner card's choice**, within the rules of this document and the contract.

## 2. The parts

### 2.1 The list

<!-- design-map:parts:start -->

| Part | Folder | Built by | In one line |
| --- | --- | --- | --- |
| `rules` | `shared/` | T02-S04 | The wire format's types, the report's and the stop's validation, and the config file's reading, which the command, the carry-over and the server share |
| `metrics` | `server/metrics/` | T02-S01 | The math and the verdicts: stored records and a time in, the state body out. No storage, no network |
| `access` | `server/access/` | T02-S02 | The Worker's own check of Access's signed assertion |
| `store` | `server/store/`, `server/records.ts` | T02-S03 | What a report and a stop do to the stored milestones and samples, and the 14-day clean-up |
| `api` | `server/worker/` | T03-S01 | The Worker: routes, the order of checks, errors, the test clock, the page's files, and the `Board` Durable Object |
| `command` | `command/`, `bin/` | T02-S04 | `swimcoach report` and `swimcoach stop`, with Commander |
| `local` | `tools/local-service/` | T02-S05 | 2.0's own service on one machine, behind a stand-in for Access |
| `carry` | `tools/carry-over/` | T02-S07 | The swap's carry-over: each card's last report, read from one service and sent to another |
| `frame` | `page/frame/`, `page/kit/`, `page/static/` | T02-S06 | The page's frame: the document, the reveal, the poll, the health box, the Status line, the strip of displays and its dots, the device and its scale, the breath, and the words every part shares |
| `overview` | `page/overview/` | T03-S03 | The overview at rest: the slots, the Cards, GO TO KEYBOARD, the GO CODE REVIEW line |
| `project` | `page/project/` | T03-S04 | A project's display: back link, name, hero, flags, chart, tiles, bars, lanes, footer |
| `alerts` | `page/alerts/` | T03-S05 | What a new ask is, the bell, the chime, the jump to the overview, the tab's title |
| `awake` | `page/awake/` | T03-S06 | The screen wake lock |
| `motion` | `page/motion/` | T04-S01 | The overview's arrivals, exits and glides, and the glide around the warning line |
| `departed` | `page/departed/` | T04-S02 | A display whose milestone left the board: the notice, the countdown, the way back |
| `copy` | `contract/`, `docs/agents/` | T01-S01 | The copied contract itself: sections that bind no code of 2.0, held unchanged by CI's baseline check |

<!-- design-map:parts:end -->

- **`rules` is T02-S04's,** which writes `shared/report-rules.ts`. `shared/contract.ts` and `shared/config.ts` are
  shared files, whole in this document, so any turn 2 card MAY add them first. So is `server/records.ts`, the stored
  records that `store` writes and `metrics` reads.
- **The page's later parts start as stubs.** T02-S06 adds a stub of every page part at its frozen path, with the
  frozen signature and the least body that type-checks, so that `page/main.tsx` imports each part once and never
  changes when a part is built. Each later card replaces its own stub folder and touches no other.
- **`api` is the only part that joins server parts.** `metrics`, `access` and `store` import nothing from one another
  but `shared/` and the types of `server/records.ts`.

### 2.2 `rules`: the wire format and the report's rules

**Knows:** the shapes of `contract/schemas/`, the name rules of `api.md` 4.1 (the two code point lists), the lane keys,
the ranges, unknown fields, `needs_me` that is empty or `null`, a JSON array, and ASCII case folding (`api.md` 4.3).
The API's date and its three paths. The server's `needs_me` sentence (`api.md` 6.4), the test clock switch's one value
(`api.md` 9), what makes a config file usable (`cli.md` 5), and how long one request waits (`cli.md` 6). The table of
`color` and `reason` with its order (`api.md` 6.6), as `verdict` of `shared/verdict.ts`, which `metrics` and `project`
both call (localswim #0153).

**MUST NOT know:** HTTP, storage, the command's flags or its words, the page. It MUST NOT use a regex `\s` or `\S`
class (`api.md` 4.1). It MUST NOT load a JSON Schema validator at run time: the Worker cannot compile one, and the
rules are few. Its own tests hold it to `report.schema.json` with Ajv, as a development dependency (section 4.4).

```ts
// shared/contract.ts — shared file. The wire format of contract/schemas/ as types, and the rules on it that several
// parts apply: the milestone's key, the server's needs_me sentence and the test clock switch's value.
export const API_DATE = "2026-12-15";
export const REPORT_PATH = "/api/2026-12-15/report";
export const STOP_PATH = "/api/2026-12-15/stop";
export const STATE_PATH = "/api/2026-12-15/state";

/** The one value of the Worker's SWIMCOACH_TEST_CLOCK that turns the test clock on, compared exactly (api.md 9). */
export const TEST_CLOCK_ON = "on";

/** Each list of values the wire format allows, as a value, with its type derived from it (contract/schemas/). */
export const AGENTS = ["codex", "claude"] as const;
export type Agent = (typeof AGENTS)[number];
export const LANE_KEYS = ["ready_for_work", "in_progress", "needs_terry", "ready_for_review", "completed"] as const;
export type LaneKey = (typeof LANE_KEYS)[number];
export type Lanes = { readonly [K in LaneKey]: number };

export interface Report {
  readonly agent: Agent;
  readonly project: string;
  readonly milestone: string;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me?: string;
}

export interface StopRequest {
  readonly project: string;
  readonly milestone: string;
}

export type SampleResult = "stored" | "duplicate" | "none";

export interface ReportResponse {
  readonly ok: true;
  readonly project: string;
  readonly milestone: string;
  readonly received_at: number;
  readonly added: boolean;
  readonly sample: SampleResult;
}

export interface StopResponse {
  readonly ok: true;
  readonly project: string;
  readonly milestone: string;
}

export type ErrorCode =
  | "invalid_json"
  | "invalid_report"
  | "invalid_stop"
  | "unsupported_media_type"
  | "body_too_large"
  | "not_found"
  | "method_not_allowed"
  | "not_tracked"
  | "unauthenticated"
  | "test_clock_disabled"
  | "invalid_test_clock"
  | "clock_went_backward"
  | "internal";

/** One violation: a JSON Pointer ("" for the whole body) and one sentence that starts with a capital. */
export interface Problem {
  readonly path: string;
  readonly message: string;
}

export interface ErrorResponse {
  readonly ok: false;
  readonly error: ErrorCode;
  readonly message: string;
  readonly problems?: readonly Problem[];
}

export interface Thresholds {
  readonly stale_minutes: number;
  readonly stall_minutes: number;
  readonly trend_minutes: number;
  readonly min_history_minutes: number;
  readonly min_block_used: number;
  readonly min_stories_for_rtr: number;
}

export const FEEDS = ["live", "stale", "idle", "no_data"] as const;
export type Feed = (typeof FEEDS)[number];
export const MODES = ["ratio", "count_and_time"] as const;
export type Mode = (typeof MODES)[number];
export const COLORS = ["done", "red", "gray", "yellow", "green"] as const;
export type Color = (typeof COLORS)[number];
export const REASONS = [
  "done",
  "needs_terry",
  "silent",
  "running_late",
  "over_budget",
  "stalled",
  "toss_up",
  "too_early",
  "on_time",
  "under_budget",
] as const;
export type Reason = (typeof REASONS)[number];
/** In order, from the sharpest rise to the sharpest fall. */
export const TREND_BINS = ["sharp_up", "up", "flat", "down", "sharp_down"] as const;
export type TrendBin = (typeof TREND_BINS)[number];
export const CALLS = ["on_time", "toss_up", "running_late"] as const;
export type Call = (typeof CALLS)[number];

export interface Trend {
  readonly delta: number;
  readonly minutes: number;
  readonly pace: number | null;
  readonly proj: number | null;
  readonly finish: number | null;
  readonly recent_done: number;
  readonly to_go: number;
}

export interface Metrics {
  readonly work: number | null;
  readonly clock: number;
  readonly rtr: number | null;
  readonly too_early: boolean;
  readonly trend: Trend | null;
  readonly trend_bin: TrendBin | null;
  readonly projection_hours: number | null;
  readonly chance_on_time: number | null;
  readonly call: Call | null;
}

/** [sample time in whole epoch seconds, RTR rounded to 4 decimals]. */
export type SparkPoint = readonly [number, number];

export interface Milestone {
  readonly project: string;
  readonly milestone: string;
  readonly agent: Agent;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me: string | null;
  readonly first_report_at: number;
  readonly updated_at: number;
  readonly last_move_at: number;
  readonly active_minutes_since_move: number;
  readonly finished: number;
  readonly total: number;
  readonly stale: boolean;
  readonly stalled: boolean;
  readonly mode: Mode;
  readonly color: Color;
  readonly reason: Reason;
  readonly metrics: Metrics;
  readonly spark: readonly SparkPoint[];
}

export interface StateBody {
  readonly now: number;
  readonly last_report_at: number | null;
  readonly feed: Feed;
  readonly thresholds: Thresholds;
  readonly milestones: readonly Milestone[];
}

/** A to Z become a to z; every other code unit is kept (api.md 4.3, 6.9). */
export function asciiLower(text: string): string {
  return text.replace(/[A-Z]/gu, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));
}

/**
 * The key of a (project, milestone): both ASCII-lowered, joined by U+0000, which no name may hold (api.md 4.1, 4.3).
 */
export function milestoneKey(project: string, milestone: string): string {
  return asciiLower(project) + String.fromCharCode(0) + asciiLower(milestone);
}

/** The server's needs_me for a milestone whose newest report sent none: null unless needs_terry > 0 (api.md 6.4). */
export function needsMeSentence(needsTerry: number): string | null {
  if (needsTerry <= 0) {
    return null;
  }
  return needsTerry === 1 ? "1 ticket in Needs Terry" : `${String(needsTerry)} tickets in Needs Terry`;
}
```

```ts
// shared/report-rules.ts — face. The report's and the stop's rules (api.md 4.1, 5).
import type { Problem, Report, StopRequest } from "./contract.ts";

export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problems: readonly Problem[] };

/** Every rule of api.md 4.1 and report.schema.json, over a parsed JSON value. One Problem per violation found. */
export declare function checkReport(body: unknown): Checked<Report>;

/** The stopRequest rules of report.schema.json, over a parsed JSON value. */
export declare function checkStop(body: unknown): Checked<StopRequest>;

/** The limits of api.md 4.1: the longest names in code points, the most hours, the most cards in a lane. */
export declare const LIMITS: {
  readonly project: 64;
  readonly milestone: 32;
  readonly needs_me: 200;
  readonly hours: 168;
  readonly lane: 999;
};
```

```ts
// shared/lanes.ts — face. Which lanes count as finished, and a milestone's totals, worked out from LANE_KEYS alone
// (api.md 4.4 step 5, 6.2). The store, the metrics, the command and the carry-over all use these.
import type { LaneKey, Lanes } from "./contract.ts";

/** The lanes whose cards are finished: Ready For Review and Completed. */
export declare const FINISHED_LANES: readonly LaneKey[];

/** The cards in the finished lanes. */
export declare function finishedOf(lanes: Lanes): number;

/** The cards in every lane. */
export declare function totalOf(lanes: Lanes): number;

/** A Lanes with its keys in LANE_KEYS's order, each count from `count`. */
export declare function lanesFrom(count: (key: LaneKey) => number): Lanes;
```

- **The lanes are named once, in `LANE_KEYS`** (localswim #0145). Code that goes over the lanes MUST go over
  `LANE_KEYS`, and code that counts finished cards or every card MUST call `finishedOf` or `totalOf`, never add lanes
  by hand. The only exceptions are a store migration, which is history (section 2.5), and the words and letters a
  person reads, which `command` keeps in a table typed by `LaneKey`, so a new lane fails to compile until it has them.
- **The limits are numbers once, in `LIMITS`.** The rules' messages and the command's help write them from it.

```ts
// shared/json.ts — face. Reading JSON that comes from outside: its bytes as text, and its objects, for the rules, the
// config file, the command and the carry-over.

/** TextDecoder is a global of Node, the Workers runtime and the browser, but not of the language. */
const web = globalThis as unknown as {
  readonly TextDecoder: new (
    label: "utf-8",
    options: { readonly fatal: true },
  ) => { decode(bytes: Uint8Array): string };
};

/** A JSON object: not null, not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The text of UTF-8 bytes, with up to two leading byte order marks dropped, as 1.0 drops them: the decoder drops one,
 * and one more is dropped here. A third stays. Throws a TypeError when the bytes are not valid UTF-8.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  return new web.TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/u, "");
}
```

```ts
// shared/cli.ts — face. What the command's one request (cli.md 6) and the carry-over's requests share.

/** How long one request waits for its answer before it gives up (cli.md 6). */
export const TIMEOUT_MS = 15_000;
```

```ts
// shared/config.ts — shared file. Reading the config file of cli.md 5, for the command and the carry-over.
import { decodeUtf8, isRecord } from "./json.ts";

/** The config file's three keys, the url's slashes at its end dropped. Unknown keys are ignored. */
export interface CliConfig {
  readonly url: string;
  readonly access_client_id: string;
  readonly access_client_secret: string;
}

/** Why a config file cannot be used (cli.md 5). Each caller puts it in its own words; the command exits 6 on any. */
export type ConfigProblem =
  | { readonly kind: "unreadable" | "not_utf8" | "not_json" | "not_object" | "bad_url" }
  | { readonly kind: "missing_keys"; readonly keys: readonly (keyof CliConfig)[] };

export type ConfigRead =
  | { readonly ok: true; readonly config: CliConfig }
  | { readonly ok: false; readonly problem: ConfigProblem };

const KEYS = ["url", "access_client_id", "access_client_secret"] as const;

/** URL is a global of Node, the Workers runtime and the browser, but not of the language. */
const web = globalThis as unknown as {
  readonly URL: new (url: string) => { readonly protocol: string };
};

function problem(found: ConfigProblem): ConfigRead {
  return { ok: false, problem: found };
}

/**
 * `bytes` is the file's content, or null when it is missing or cannot be read. Up to two leading byte order marks are
 * accepted, as 1.0 accepts them; a third is not valid JSON. A key is missing when it is absent, not a string, or empty,
 * and every missing key is named, in the order of KEYS, before the url is checked. The url MUST parse, and be http: or
 * https:.
 */
export function readConfig(bytes: Uint8Array | null): ConfigRead {
  if (bytes === null) {
    return problem({ kind: "unreadable" });
  }
  let text: string;
  try {
    text = decodeUtf8(bytes);
  } catch {
    return problem({ kind: "not_utf8" });
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return problem({ kind: "not_json" });
  }
  if (!isRecord(value)) {
    return problem({ kind: "not_object" });
  }
  const record: Readonly<Record<string, unknown>> = value;
  const found: Record<string, string> = {};
  const missing: (keyof CliConfig)[] = [];
  for (const key of KEYS) {
    const entry = record[key];
    if (typeof entry === "string" && entry !== "") {
      found[key] = entry;
    } else {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    return problem({ kind: "missing_keys", keys: missing });
  }
  const url = (found.url ?? "").replace(/\/+$/u, "");
  let protocol: string;
  try {
    protocol = new web.URL(url).protocol;
  } catch {
    return problem({ kind: "bad_url" });
  }
  if (protocol !== "http:" && protocol !== "https:") {
    return problem({ kind: "bad_url" });
  }
  return {
    ok: true,
    config: {
      url,
      access_client_id: found.access_client_id ?? "",
      access_client_secret: found.access_client_secret ?? "",
    },
  };
}
```

- **The 15-second timeout of `cli.md` 6 is written once, in `shared/cli.ts`** (localswim #0145). `command` and `carry`
  each MUST import it, so the carry-over waits as long as the command does.
- **`shared/json.ts` is the one reading of outside JSON's bytes and objects** (localswim #0145). Code of `rules`,
  `command` and `carry` that asks whether a value is a JSON object MUST call `isRecord`, and code that reads a JSON
  file's bytes MUST call `decodeUtf8`, which drops up to two leading byte order marks as 1.0 does. The Worker's body
  keeps its own one mark (`api` part), as 1.0 does.
- **`readConfig` is the one reading of the config file.** The command reads the file's bytes through `CommandIo`,
  gives `null` when it cannot, and words each problem as 1.0 does (exit 6); the carry-over reads its two files the same
  way. Neither checks the file by any other rule.

### 2.3 `metrics`: the math and the verdicts

**Knows:** `api.md` 6 entire, and with it `concept.md` section 4: the counted cards, active time in whole seconds, the
clock against the cap now in force, the comparison sample, the trend's and the chance's formulas, the bins, the call,
the too-early gates, `mode`, `stale`, `stalled`, `active_minutes_since_move`, `needs_me` with the server's sentence
from `needsMeSentence`, `feed`, the thresholds, `spark` and the order of milestones. It gives each milestone its
`color` and `reason` by `api.md` 6.6's table, which it MUST read through `verdict` of `shared/verdict.ts` and MUST NOT
write again (localswim #0153). The golden fixtures are its tests.

**MUST NOT know:** storage, SQL, HTTP, the real clock (every time is an argument), the page, how a sample came to be
stored or not. It MUST NOT round a value of `metrics` (`api.md` 6.3). It MUST order milestones by code point where
`api.md` 6.9 says so, which is not JavaScript's comparison of UTF-16 code units once a name holds a character beyond
U+FFFF.

The records it reads are a shared file, because `store` writes them in the same turn:

```ts
// server/records.ts — shared file. One tracked milestone as stored, which store writes and metrics reads.
import type { Agent, Lanes } from "../shared/contract.ts";

/** One stored sample (api.md 4.4 step 5), as the report gave it. */
export interface SampleRecord {
  readonly at: number;
  readonly active_hours: number;
  readonly finished: number;
  readonly total: number;
  readonly needs_terry: number;
}

/** One tracked milestone as stored: the newest report and the times of api.md 4.4. */
export interface MilestoneRecord {
  readonly project: string;
  readonly milestone: string;
  readonly agent: Agent;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  /** The newest report's own needs_me, or null when it sent none. Never the server's sentence. */
  readonly needs_me: string | null;
  readonly first_report_at: number;
  readonly updated_at: number;
  readonly last_move_at: number;
  /**
   * The active_hours of the report that last changed a lane count, or whose hours last went down (api.md 4.4 steps 3,
   * 4).
   */
  readonly move_hours: number;
  /**
   * The trend reads only samples received at or after this time: first_report_at, or the last report whose hours went
   * down.
   */
  readonly trend_from: number;
}

export interface TrackedMilestone {
  readonly record: MilestoneRecord;
  /** Every stored sample, oldest first, those before trend_from included (they stay in spark). */
  readonly samples: readonly SampleRecord[];
}
```

```ts
// server/metrics/api.ts — face.
import type { Metrics, StateBody, Thresholds } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";

export const THRESHOLDS: Thresholds = {
  stale_minutes: 25,
  stall_minutes: 45,
  trend_minutes: 60,
  min_history_minutes: 45,
  min_block_used: 0.15,
  min_stories_for_rtr: 3,
};

/** api.md 6.3 for one milestone. */
export declare function computeMetrics(tracked: TrackedMilestone, thresholds: Thresholds): Metrics;

/** The whole GET state body at `now` (api.md 6), milestones in the order of api.md 6.9. */
export declare function buildState(board: readonly TrackedMilestone[], now: number): StateBody;
```

- **The golden fixtures are replayed in the part's own tests**, by a small helper there that turns a fixture's
  samples into `SampleRecord`s with `api.md` 4.4's rules for "none" and for hours that go down. The helper is test
  code: `store` owns those rules for the running service.
- **`color` is checked against `api.md` 6.6, never against a fixture's `color`** where the two disagree
  (`contract/README.md`, "For the Lead", item 2).

### 2.4 `access`: the sign-in check

**Knows:** every rule of `api.md` 2: the `Cf-Access-Jwt-Assertion` header, RS256 and nothing else, the team's
published keys at `https://<team domain>/cdn-cgi/access/certs`, `iss`, `aud`, `exp`, `nbf`, the caller's name, and
that a check that cannot be made fails. What a well-formed team domain and AUD tag are.

**MUST NOT know:** routes, bodies, the test clock, the board, what the request wants. It MUST NOT tell the client why
it failed: the reason is for tests and logs, and the answer is always the same `401`. It verifies with `jose`, the
library 1.0 also uses (vision section 3: third-party parts are not 1.0's code), and MUST NOT verify a signature by
code of its own.

```ts
// server/access/api.ts — face.

/** The Worker's settings, as the deployment gives them. Either MAY be missing or malformed: then every check fails. */
export interface AccessSettings {
  readonly teamDomain: string | undefined;
  readonly aud: string | undefined;
}

/** Fetches the team's published keys. The Worker passes the global fetch; tests pass their own. */
export type KeyFetch = (url: string) => Promise<Response>;

export type AccessResult =
  | { readonly ok: true; readonly caller: string }
  | { readonly ok: false; readonly why: string };

export interface AccessCheck {
  /**
   * Checks the request's Cf-Access-Jwt-Assertion at `nowSeconds`, which is always the real clock, never the test clock.
   */
  check(headers: Headers, nowSeconds: number): Promise<AccessResult>;
}

/** One per isolate: it keeps the fetched keys between requests, and fetches again for a key it does not hold. */
export declare function createAccessCheck(settings: AccessSettings, fetchKeys: KeyFetch): AccessCheck;
```

### 2.5 `store`: the board's storage

**Knows:** `api.md` 4.3, 4.4, 5, the `409 clock_went_backward` rule of section 9, and 10: the key, the newest
spelling, adding on the first report, the snapshot, a move, hours that go down, the three cases of a sample (stored,
duplicate, none), the atomic step, stop, and the 14-day clean-up. Its own tables.

**MUST NOT know:** HTTP, Access, the test clock header (it is given `at`), the math past `api.md` 4.4's own
conditions, the page. It MUST NOT store a computed value of `api.md` 6 (work and clock are not stored, 4.4 step 5).

```ts
// server/store/api.ts — face.
import type { Report, SampleResult, StopRequest } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";

export type SqlValue = string | number | null;
export type SqlRow = { readonly [column: string]: SqlValue };

/** The little of SQLite the store needs. The Durable Object's storage and node:sqlite each get an adapter. */
export interface Sql {
  exec(query: string, ...bindings: SqlValue[]): SqlRow[];
  /** Runs `body` as one transaction: all of it or none of it. */
  transaction<T>(body: () => T): T;
}

export type ReportOutcome =
  | {
      readonly kind: "stored";
      readonly project: string;
      readonly milestone: string;
      readonly received_at: number;
      readonly added: boolean;
      readonly sample: SampleResult;
    }
  | { readonly kind: "clock_went_backward" };

export type StopOutcome =
  | { readonly kind: "stopped"; readonly project: string; readonly milestone: string }
  | { readonly kind: "not_tracked" };

export declare class BoardStore {
  /** Makes the tables when they are missing. */
  constructor(sql: Sql);
  /** api.md 4.4 at time `at`, as one atomic step; or nothing at all when `at` is before the milestone's updated_at. */
  report(report: Report, at: number): ReportOutcome;
  /** api.md 5, as one atomic step. */
  stop(request: StopRequest): StopOutcome;
  /** Every tracked milestone with all its samples, in no particular order. */
  read(): TrackedMilestone[];
  /** Deletes the samples received more than 14 days before `now` (api.md 10). Returns how many. */
  prune(now: number): number;
}
```

- **`store` and `metrics` share only `server/records.ts`,** which holds types alone. No code of one runs the other.
- **`api.md` 4.4's steps and section 9's 409 are decided in `server/store/report-step.ts`** (localswim #0154), by a
  pure function over the report, its time, and the milestone and newest sample the transaction read. `BoardStore`
  reads those, calls it, and applies its result, the milestone and then the sample, so the rules' own tests need no
  database.
- **The adapters:** `server/store/sql-durable.ts` wraps a Durable Object's `ctx.storage.sql` and
  `ctx.storage.transactionSync`; `server/store/sql-node.test-support.ts` wraps `node:sqlite` for the part's tests.
- **Every table and index the store makes MUST have a name that starts with `sc2_`, and the store MUST NOT read,
  change or drop any other.** Another version's class can run in 2.0's object for a moment after a deploy and create
  its own tables there: on `swimcoach-test`, 1.0's class did, under the plain names the store first used, and
  `CREATE TABLE IF NOT EXISTS` then kept them (localswim #0137, `docs/proofs/real-address.md`). The part's tests,
  over `node:sqlite` and in a Durable Object, run the store beside such tables and check they are left as they were.
- **The tables have a version, and change only by a migration** (localswim #0145, `server/store/migrations.ts`). The
  version is the one row of `sc2_schema`; nothing else of SQLite or of the object holds it, because another class can
  share both. `MIGRATIONS[n - 1]` takes the tables from version n - 1 to n, and the store's constructor runs each
  migration the board has not, once, in order, with the new version, as one transaction. At the latest version it
  only reads.
  - **A migration MUST NOT change once merged.** A change to a column, a table or an index MUST be a new migration at
    the end, written as SQL of its own, never worked out from `LANE_KEYS` or from the store's queries; the queries are
    written for the latest version.
  - **Version 1 is the `sc2_` tables of localswim #0137, as `CREATE ... IF NOT EXISTS`.** Every board made before
    versions has those tables and no `sc2_schema`, so it is a version-1 board: version 1's migration leaves its tables
    and rows as they are, and only `sc2_schema` is added. Such a board MUST NOT be rebuilt.
  - **A board at a version newer than the build MUST NOT be opened:** the constructor throws and writes nothing, and
    nothing migrates down.
  - **The deploy window.** For up to a minute after a deploy, the previous build still runs in the object (1.0's
    `docs/planning/2.0-questions.md`, item 23), and an instance it opened before the migration keeps running its own
    queries on the migrated tables. So a migration SHOULD leave the previous build's queries working: it adds tables,
    or columns with a default, and MUST NOT rename or drop a table or column in the same release that stops using it.
    The rename or drop waits for a later release.
  - **A rollback past a migration makes every open throw** until the newer build is back, because the board is newer
    than the build. The rollback plan of a deploy that adds a migration MUST say so.
  - **The api part's `Board` makes its store inside `blockConcurrencyWhile` in its constructor**, before the callback's
    first `await`, so no request reaches the object until its tables are at the build's version, and a migration that
    throws resets the object instead of serving from half-made tables.
  - **The part's tests prove it** over `node:sqlite` (`migrations.test.ts`: a version-1 board holding rows opens
    unchanged; later versions run once, in order; a failure part way changes nothing; a newer board is refused; a
    second open only reads; foreign tables are untouched) and in a real Durable Object (`durable.test.ts`).

### 2.6 `api`: the Worker

**Knows:** `api.md` 1, 3, 4.2, 4.5, 7, 8 and 9: the routes and their methods, the page's files and their path forms,
the exact order of checks, `Content-Type`, the 16 KiB limit, a leading byte order mark, UTF-8, JSON, every error code
and status, `Allow`, `Cache-Control`, the test clock header, its pattern and its switch, `/healthz`. The `Board`
Durable Object and its one object. How the parts join.

**MUST NOT know:** a formula, a verdict, a name rule, SQL, how a token is verified. It MUST NOT recompute anything
`metrics` returns, and MUST NOT check a body by any rule but `checkReport` and `checkStop`.

```ts
// server/worker/api.ts — face. DurableObjectNamespace and Fetcher are the Workers types' globals in server/.
import type { Report, StateBody, StopRequest } from "../../shared/contract.ts";
import type { AccessCheck } from "../access/api.ts";
import type { ReportOutcome, StopOutcome } from "../store/api.ts";

/** The Worker's bindings and settings. The production configuration MUST NOT define SWIMCOACH_TEST_CLOCK. */
export interface Env {
  readonly BOARD: DurableObjectNamespace;
  readonly ASSETS: Fetcher;
  readonly ACCESS_TEAM_DOMAIN?: string;
  readonly ACCESS_AUD?: string;
  readonly SWIMCOACH_TEST_CLOCK?: string;
}

/**
 * The one object of the Board class that 2.0 uses: a name of 2.0's own, so it starts empty and 1.0's stays as it was
 * (plan section 4).
 */
export const BOARD_OBJECT = "swimcoach-2.0-board";

/** What the request pipeline asks of the board. The Durable Object's methods, and a fake in tests. */
export interface BoardPort {
  report(report: Report, at: number): Promise<ReportOutcome>;
  stop(request: StopRequest): Promise<StopOutcome>;
  state(now: number): Promise<StateBody>;
}

export interface Deps {
  readonly access: AccessCheck;
  readonly board: BoardPort;
  /** Answers a GET of a page file from the built page. */
  readonly assets: (request: Request) => Promise<Response>;
  /** True only when SWIMCOACH_TEST_CLOCK is exactly TEST_CLOCK_ON of shared/contract.ts. */
  readonly testClock: boolean;
  /** The real clock, in epoch seconds. */
  readonly now: () => number;
}

/**
 * Every request, in the order of api.md 4.2. Never throws: anything unexpected is 500 internal, with nothing changed.
 */
export declare function handle(request: Request, deps: Deps): Promise<Response>;
```

- **`server/worker/index.ts` is the entry:** its `fetch` builds `Deps` once per isolate from `Env` and calls
  `handle`, and it exports the `Board` class. `Board` extends `DurableObject`, makes a `BoardStore` over its SQLite,
  and offers `BoardPort`'s three methods as its RPC methods, `state` being `buildState(store.read(), now)`. Its
  `alarm()` calls `store.prune` on the real clock and sets the next alarm a day later; the constructor sets the first
  one when none is set. 1.0 deletes old samples once a day too (`concept.md` 6.4).
- **The page's files** are the built page (section 4.3) in the Worker's static assets, with `run_worker_first` on,
  so that Access is checked before any file is served. A page file's path has one of these forms, which pick the route
  whatever the method (`api.md` 3): `/manifest.webmanifest`, `/css/<name>.css`, `/js/<name>.js`, `/js/<path>.js`,
  `/fonts/InterVariable-latin.woff2`, `/icons/<name>.png`. In `/css/` and at the top of `/js/`, `<name>` is 1.0's
  `[a-z]+`; in `/icons/` it is 1.0's `[a-z0-9-]+`. `<path>` is one or more folders and a name, each `[a-z0-9-]+`
  and joined by `/`, as 2.0's build writes them. Nested `/js/` paths and `/fonts/` are 2.0's own names, which
  `api.md` 3 allows, so a method but `GET` on one of them is `405` where 1.0 answers `404`; no client depends on these
  names. Every other path is `404`, as in 1.0. `GET /` serves `index.html`. Each is served with
  `Cache-Control: public, max-age=0, must-revalidate` and an `ETag` (UX-268). A `GET` of a page file the build does
  not hold is `404 not_found` in the contract's error shape, never the static assets' own answer.
- **That 2.0's object starts empty** is T01-S04's to prove on `swimcoach-test`, by the plan's section 4.
- **There is no other path for local use or tests.** The test clock switch is the only setting that makes the Worker
  behave differently, and the local service changes nothing else (section 2.8).

### 2.7 `command`: `swimcoach`

**Knows:** `cli.md` 1 to 7: Commander and its options, the short forms, the three value checks in Commander's
per-value hook, the flag number rules (`.5`, `5.` and `1e1` refused, whole lane counts), `--file` with UTF-8 and a
byte order mark, the config file and its path on each platform, the HTTP request with its headers, no redirects, the
15-second timeout, every exit code, the words 1.0 prints (they are 2.0's too: `2.0-questions.md` item 13), how a
problem is named by flag or by pointer, and that the secret is never printed. `bin/swimcoach` and
`bin/swimcoach.cmd`, which agents run by path.

**MUST NOT know:** the server's internals or storage, the test clock (it MUST NOT send its header). It MUST NOT keep
help text of its own (`cli.md` 1), and MUST NOT check a report by any rule but `checkReport`, so that it refuses exactly
what the server refuses.

```ts
// command/api.ts — face.

/** Everything the command touches outside itself, so that tests can stand in for each. */
export interface CommandIo {
  readonly argv: readonly string[];
  readonly platform: NodeJS.Platform;
  /** HOME and USERPROFILE, read for the default config path and nothing else. */
  readonly home: { readonly HOME: string | undefined; readonly USERPROFILE: string | undefined };
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly readFile: (path: string) => Promise<Uint8Array>;
  readonly readStdin: () => Promise<Uint8Array>;
  readonly fetch: typeof fetch;
}

/** Runs one command line and resolves with its exit code (cli.md 4). Never rejects. */
export declare function runCommand(io: CommandIo): Promise<number>;
```

- **`command/main.ts`** builds the real `CommandIo` and exits with `runCommand`'s code. `bin/swimcoach` (a POSIX shell
  script) and `bin/swimcoach.cmd` run `node <the repository>/command/main.ts` with every argument, found from their
  own place, so they work from any folder and need nothing on `PATH` but `node`.
- **`--version` prints 2.0's version**, from the root `package.json`: the one change Terry can see (vision section 1).

### 2.8 `local`: the local service

**Knows:** how to start a Worker from a Wrangler config on this machine with Wrangler's local runtime, the stand-in
for Access, the stand-in team's keys, and the config file in `cli.md` 5's shape.

**MUST NOT know:** anything the suites do, or anything of 2.0's Worker but its Wrangler config's path. The suites MUST
NOT import it (1.0's `tools/local-service/README.md`, "For V2"). It MUST NOT give the Worker a setting production
lacks, but `SWIMCOACH_TEST_CLOCK` set to `TEST_CLOCK_ON` when asked, and the stand-in team's domain and AUD tag in place
of the real ones.

Its command line is kept as 1.0's README gives it, so that the npm scripts read the same, and it starts the
repository's `wrangler.jsonc` at its top level:

```text
node tools/local-service/run.ts [--test-clock] [-- <command> [arguments]]
```

```ts
// tools/local-service/api.ts — face. What run.ts is made of, so that tests start a Worker of their own.

export interface LocalOptions {
  /** The Wrangler config of the Worker to start, at its top level. run.ts gives the repository's wrangler.jsonc. */
  readonly wranglerConfig: string;
  /** Sets SWIMCOACH_TEST_CLOCK to TEST_CLOCK_ON of shared/contract.ts. Without it the Worker has no such setting. */
  readonly testClock: boolean;
}

export interface LocalService {
  /** The address the clients use: the stand-in for Access, on 127.0.0.1. */
  readonly url: string;
  /** A config file in cli.md 5's shape, with url and the stand-in's service token. */
  readonly config: string;
  /** Stops the Worker and the stand-in, and removes the config file. */
  close(): Promise<void>;
}

/** Resolves once the service answers. Creates the config's assets folder, empty, when it is absent. */
export declare function startLocalService(options: LocalOptions): Promise<LocalService>;
```

- **With a command,** `run.ts` adds `--config <file>` at the command's end, runs it, stops the service and exits with
  the command's status. **Without one,** it prints `Ready. Config file: <path>` once the service answers, and runs
  until SIGINT or SIGTERM.
- **The stand-in for Access** is a proxy on 127.0.0.1: no token is redirected to a login page, a wrong one gets
  `403`, and the right one gets a signed assertion in `Cf-Access-Jwt-Assertion`, which replaces any the client sent.
- **The keys are answered inside the process**, through the runtime's outbound hook: the Worker's ordinary
  `fetch` of `https://<team domain>/cdn-cgi/access/certs` reaches the stand-in, and every other outbound request
  fails. The Worker's code has no local path.
- **The test clock is off unless asked for**, whatever the shell or a `.dev.vars` file says. Each start is a new,
  empty board, and every listener is on 127.0.0.1.
- **The assets folder is made, empty, when it is absent**, so that the service starts before the page is built. The
  suites that read the page build it first (section 4.2).
- **T02-S05 proves it with a stand-in Worker of its own**, in `tools/local-service/stand-in/`: a `wrangler.jsonc` and
  a Worker that answers with what reached it (the assertion, the settings, the keys it fetched). 2.0's Worker is
  written in turn 3, and T03-S01 proves it through this service.

### 2.9 `carry`: the swap's carry-over

**Knows:** `GET` state and `POST` report, as a client of `api.md`, through two config files read by `readConfig`
(`shared/config.ts`).

**MUST NOT know:** either service's storage. It MUST NOT send what a report cannot carry.

```text
node tools/carry-over/run.ts --from <config> --to <config> [--dry-run] [--skip-existing]
```

- **For each milestone of the source's state** it sends one report to the target: `agent`, `project`, `milestone`,
  `active_hours`, `cap_hours` and `lanes` as they are, and `needs_me` unless it equals
  `needsMeSentence(lanes.needs_terry)` of `shared/contract.ts` (`api.md` 6.4), which the target makes again by
  itself. So every card, ask and finished milestone arrives, and no trend does (plan section 4, item 3).

### 2.10 The page: `frame`

The page is Preact with TSX, as the vision decides and T01-S03 proves. Every part of it reads the state body and
nothing else of the server. **No part of the page recomputes a verdict:** `color`, `reason`, `mode`, `stale`,
`stalled` and every metric come from the server (`api.md` 6), and "done" on the page is `color === "done"`. For the
one call the state body does not carry, a red display's call without its ask (UX-249), `project` asks the server's own
table, `verdict` of `shared/verdict.ts`, with the milestone's fields as the body gives them.

**Knows:** `page-hooks.md` "The document", "The Status line", "The displays" (but the departed notice), "The palette",
"Elements that stay", the events, the replaced browser calls and the mechanisms the section 3 table gives it.
Concretely: `index.html` with `html.loading`, the viewport and its rewrite on the iPad, the manifest and the home-screen
icon as a data URI, the typeface's one `@font-face`, the reveal (DOM, first poll, font, 3 s at most, the 0.2 s fade on
`body`), the poll (every 5 s, one at a time, 8 s at most, at once on a return to view, `Response.json` in the same
task), reading an answer (UX-244), the sign-in reload and the retired-date reload with their records in session
storage, the health box and its states, its fades and the displays' gray, the warning line's words and its tick, the
mark and wordmark and their tap, the strip of displays (scrolling, swipes, arrow keys, dots, glides and jumps), a
departed display's class and its dot's class and label (section 2.16), drawing a poll with one synchronous `render()`
and calling the draw and warn hooks around it, the desktop column, the iPad's mark and scale, the breath of
`#health i` and of every `.breath`, the palette's tokens, and the shared words and clock hand of `page/kit/`.

**Before the first good poll the strip has no display and no dot**, as 1.0 draws neither while the box waits
([`docs/proofs/look.md`](proofs/look.md), `overview-waiting`).

**Its decisions are pure modules beside `frame.tsx`, each with a Node test** (localswim #0147): `answer.ts`,
`breath.ts`, `device.ts`, `fade.ts`, `health.ts`, `poll.ts`, `reloads.ts` and `strip.ts`. `views.tsx` draws the
Status line, the strip and the dots, and `frame.tsx` holds the page's state and applies the decisions to it. The
values the script writes as well as `frame.css` or `index.html` (the breaths' names and cycle, the displays' gray,
the phone's viewport) are checked against each other by `frame-css.test.ts`, so they MUST NOT drift apart.

**MUST NOT know:** what is on a Card or a project display, what an ask is, the chime, the wake lock, how the
overview's cards move, or how a departed display counts down. It reaches each of those only through the frozen
interfaces below.

```ts
// page/frame/api.ts — shared file. What every page part is given.
import type { StateBody } from "../../shared/contract.ts";

/** The health box's states. "waiting" is the ellipsis box before the first good poll. */
export type Health = "waiting" | "live" | "stale" | "offline" | "signin";

/** "tablet" is UX-216's mark; a laptop has a fine pointer; a phone is everything else. */
export type Device = "phone" | "tablet" | "laptop";

/** A display: the overview, or one milestone by milestoneKey() of shared/contract.ts. */
export type DisplayKey = string;
export const OVERVIEW: DisplayKey = "*all*";

export type Unsubscribe = () => void;

/** Called around each synchronous render() that draws the strip, in its task. */
export interface DrawHooks {
  /** Just before render(): the DOM still shows the last drawing. */
  readonly before?: () => void;
  /** Just after render(): the DOM shows the new one. */
  readonly after?: () => void;
}

export interface PageApi {
  readonly device: Device;
  /** prefers-reduced-motion: reduce, read at the time of the call. */
  reducedMotion(): boolean;
  /** document.hidden, read at the time of the call. */
  hidden(): boolean;
  /**
   * The page's clock in epoch seconds: the last good body's now, aged by the time since it was read; Date before the
   * first.
   */
  now(): number;
  /** The last good body, or null before the first. */
  board(): StateBody | null;
  health(): Health;
  /** The display most in view. */
  inView(): DisplayKey;
  /** Glides to a display, or jumps under reduced motion (UX-281). Resolves once it is at rest there. */
  go(key: DisplayKey): Promise<void>;
  /** Draws the strip of displays again from the last good body, as after a poll. */
  redraw(): void;
  /** After a good poll's body is drawn. `first` is true for the first good poll of this load. */
  onGoodPoll(listener: (body: StateBody, first: boolean) => void): Unsubscribe;
  onHealth(listener: (health: Health) => void): Unsubscribe;
  /** A touchstart, pointerdown or keydown anywhere, in the capture phase. A lone scripted click is none. */
  onGesture(listener: (event: Event) => void): Unsubscribe;
  /** visibilitychange on document, with !document.hidden. */
  onVisible(listener: (visible: boolean) => void): Unsubscribe;
  /**
   * Around every render() of the strip, a poll's or redraw()'s. A part reads places here, never through component
   * state, hooks or a layout effect (docs/proofs/preact.md, rule 4).
   */
  onDraw(hooks: DrawHooks): Unsubscribe;
  /** In the task that changes #warn's text, once the text is in: the line's room was `before` px and is `after` px. */
  onWarn(listener: (before: number, after: number) => void): Unsubscribe;
}

/** The class the frame breathes while the box says LIVE (UX-211, UX-233). The overview puts it on GO TO KEYBOARD. */
export const BREATH_CLASS = "breath";
```

```ts
// page/kit/words.ts — face. The words more than one part writes. Pure, so Node tests it as it is.
import type { Milestone, Reason, TrendBin } from "../../shared/contract.ts";

/** Every time on the page: "3:07pm", "12:00am" (UX-194). */
export declare function fmtTime(epochSeconds: number): string;
/** "7m", "1h 05m": rounded once to the nearest minute, never below "1m" (UX-261). */
export declare function fmtDuration(seconds: number): string;
/** Plain minutes, "75m", for the look-back and the too-early gate (UX-261's exception). */
export declare function fmtMinutes(minutes: number): string;
/** Used hours: up to two decimals, trailing zeros dropped (UX-259). */
export declare function fmtHours(hours: number): string;
/** A cap: as fmtHours, but whole hours keep ".0", and never "0.00" (UX-282). */
export declare function fmtCap(hours: number): string;
/** "Sharp up", "Up", "Flat", "Down", "Sharp down" (UX-260). */
export declare function binWords(bin: TrendBin): string;
/** A milestone's title: the project, a space, the milestone (UX-031, api.md 6.2). */
export declare function titleOf(milestone: Pick<Milestone, "project" | "milestone">): string;
/**
 * The words for a reason but needs_terry, which a Card and a project's hero both write (api.md 6.6; UX-273 for the
 * budgets). `asOf` is the time a silent agent's age counts to; the caller chooses it.
 */
export declare function reasonWords(reason: Exclude<Reason, "needs_terry">, milestone: Milestone, asOf: number): string;
```

```ts
// page/kit/hand.tsx — face. The clock hand that a Card and a project's hero both draw.
import type { VNode } from "preact";
import type { TrendBin } from "../../shared/contract.ts";

/**
 * svg.hand with its aria-label, drawn pointing at its hour (UX-057 to UX-062). Placing it by the last digit is the
 * caller's.
 */
export declare function Hand(props: { readonly bin: TrendBin }): VNode;
```

### 2.11 The page: `overview`

**Knows:** `page-hooks.md` "The overview": the model of the overview (GO TO KEYBOARD first when any milestone is
red, then one Card for each milestone neither red nor done, in the server's order), the slot grids (3/6 on the phone,
4/9 on the iPad), the slot height from the measured Card display area and its minimums, half slots, a Card's look in
each color and reason with its Title line, Detail blurb, RTR and hand, the GO CODE REVIEW line, the empty states, and a
tap on a Card, GO TO KEYBOARD or the line.

**MUST NOT know:** how anything moves (it draws the overview at rest and asks `OverviewMotion` for the rest), the
health box, the poll, sound.

- **The overview joins the frame to the motion.** It registers one `PageApi.onDraw` and one `PageApi.onWarn`, once,
  from `installOverview`, before the first poll, and in them calls `OverviewMotion.measure`, `play` and `warn` with its
  own `OverviewDom`. The frame's `#pages` and `#warn` reach it through `installOverview`'s `OverviewStrip`, and the
  motion through `OverviewDom`, never by id. So the frame never knows an
  element of the overview, the motion never knows the frame, and T02-S06, T03-S03 and T04-S01 edit none of one
  another's files.
- **Each ghost `leaving` returns is drawn in the same keyed array as the items, with its own key, at its old place**,
  never in a second array and never moved to the end (`docs/proofs/preact.md`, rules 1 and 2).
- **GO TO KEYBOARD is first in that array**, so that Preact never moves it, which would restart its breath in WebKit
  (rule 2). The overview's own browser cases MUST keep checking that a reorder leaves it in place.

```ts
// page/overview/api.ts — face. Built by T03-S03; installed once by T06-S04.
import type { ComponentType } from "preact";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import type { Device, DisplayKey, PageApi } from "../frame/api.ts";
import type { OverviewMotion } from "../motion/api.ts";

export type SlotItem =
  | {
      readonly kind: "keyboard";
      readonly key: "*keyboard*";
      readonly names: readonly string[];
      readonly first: DisplayKey;
    }
  | { readonly kind: "card"; readonly key: DisplayKey; readonly milestone: Milestone };

export interface OverviewModel {
  /** GO TO KEYBOARD first while any milestone is red, then the Cards in the server's order. */
  readonly items: readonly SlotItem[];
  /** The done milestones: how many, and the first in the server's order. */
  readonly done: { readonly count: number; readonly first: DisplayKey | null };
  /** "no_reports": nothing tracked. "nothing_running": every milestone done. */
  readonly empty: "none" | "no_reports" | "nothing_running";
}

export interface SlotGeometry {
  readonly half: boolean;
  /** One slot's height in px: the value of --slot. */
  readonly slot: number;
  /** The top of slot `index` in px from the top of .cards. */
  top(index: number): number;
}

export declare function overviewModel(body: StateBody): OverviewModel;
/** `area` is the Card display area's height in px, less the GO CODE REVIEW line's room when there is one. */
export declare function slotGeometry(model: OverviewModel, area: number, device: Device): SlotGeometry;

export interface OverviewProps {
  readonly page: PageApi;
  readonly body: StateBody;
  readonly motion: OverviewMotion;
}

/** The frame's elements the overview reads and hands the motion (contract/page-hooks.md, "Elements that stay"). */
export interface OverviewStrip {
  /** #pages, the strip of displays. Its first section.page is the overview's. */
  readonly pages: HTMLElement;
  /** #warn, the warning line. */
  readonly warn: HTMLElement;
}

export interface OverviewPart {
  /**
   * The children of the overview's section.page. It draws its props' body with the page and the motion it was
   * installed with.
   */
  readonly Overview: ComponentType<OverviewProps>;
}

/**
 * Called once, before the first poll. Registers one page.onDraw and one page.onWarn, and watches the size of #pages
 * and the typeface's loading, for the life of the page.
 */
export declare function installOverview(page: PageApi, motion: OverviewMotion, strip: OverviewStrip): OverviewPart;
```

### 2.12 The page: `project`

**Knows:** `page-hooks.md` "A project display", and `concept.md` 3.3 with its ledger rows: the back link, the name,
the hero with its hand and words, the flags, RTR today with its scale and labels, the Projection tiles and their
words, Work against time, Swimlanes with the 100% bar and their colors, the footer, a small block's display, a done
display, a red display's colors.

**MUST NOT know:** the strip, the dots, the departed notice, motion, the poll.

```ts
// page/project/api.ts — face. A stub by T02-S06; built by T03-S04.
import type { ComponentType } from "preact";
import type { Milestone, Thresholds } from "../../shared/contract.ts";
import type { PageApi } from "../frame/api.ts";

export interface ProjectProps {
  readonly page: PageApi;
  readonly milestone: Milestone;
  readonly thresholds: Thresholds;
}

/** The children of a project's section.page, from .back to .foot. */
export declare const ProjectDisplay: ComponentType<ProjectProps>;
```

### 2.13 The page: `alerts`

**Knows:** what a new ask is (UX-237, UX-238, UX-280), one chime and one jump per poll, Alerts on at every load and
never stored, sound that waits for a gesture, the bell's three looks and its labels, its taps and the 1.5 s rule, the
chime's two tones on the stand-in audio context, `navigator.vibrate`, `statechange`, the tab's title.

**MUST NOT know:** how the page polls, how a display is drawn, where the overview is but by `page.go(OVERVIEW)`.

```ts
// page/alerts/api.ts — face. A stub by T02-S06; built by T03-S05.
import type { ComponentType } from "preact";
import type { PageApi } from "../frame/api.ts";

export interface Alerts {
  /** #snd, which the frame draws as the Status line's third part. */
  readonly Bell: ComponentType<Record<string, never>>;
}

/** Called once, before the first poll. Listens to page.onGoodPoll and page.onGesture; sets document.title. */
export declare function installAlerts(page: PageApi): Alerts;
```

### 2.14 The page: `awake`

**Knows:** UX-213 and UX-217: the lock while in view, the 30 minutes since a gesture on the phone, none on the iPad,
the lock taken again on a return to view, `navigator.wakeLock` read at the time of use, a refusal, `release`.

**MUST NOT know:** anything drawn.

```ts
// page/awake/api.ts — face. A stub by T02-S06; built by T03-S06.
import type { PageApi } from "../frame/api.ts";

/** Called once at start. Listens to page.onGesture and page.onVisible. */
export declare function installAwake(page: PageApi): void;
```

### 2.15 The page: `motion`

**Knows:** UX-177 to UX-181, UX-190, UX-235, UX-250 and UX-251, and `page-hooks.md`'s mechanisms for a move: three
phases of 0.3 s, which way each thing leaves and arrives, the glide that resizes across the 3/6 or 4/9 boundary with
the Title line's size, the copies of what leaves (`.ghost`), the glide of the cards, `#pages` and `#warn`'s clip
around the warning line, and when nothing moves.

**MUST NOT know:** what a Card shows, the poll, the health box's states, sound.

```ts
// page/motion/api.ts — face. Built by T04-S01.
import type { OverviewModel, SlotGeometry, SlotItem } from "../overview/api.ts";

/** One drawing of the overview at rest. */
export interface OverviewFrame {
  readonly model: OverviewModel;
  readonly geometry: SlotGeometry;
}

/** A copy of something that leaves, which the overview draws with the class "ghost" until play() is done with it. */
export interface Ghost {
  readonly key: string;
  readonly item: SlotItem | "donebar";
  readonly top: number;
  readonly height: number;
}

export interface OverviewDom {
  readonly pages: HTMLElement;
  readonly warn: HTMLElement;
  /** The overview's section.page: the display that scrolls its cards. */
  readonly section: HTMLElement | null;
  readonly cards: HTMLElement | null;
  readonly doneBar: HTMLElement | null;
  card(key: string): HTMLElement | null;
  /** The Title line of the Card `key` at rest, whose size glides with its slot's. */
  title(key: string): HTMLElement | null;
  ghost(key: string): HTMLElement | null;
  /**
   * Draws the overview again from the last good body, as PageApi.redraw() does: how play() takes out a ghost once its
   * exit has ended, or at once when nothing may move.
   */
  redraw(): void;
}

/** Why nothing may move now (UX-190, UX-235, UX-251). Read at the time of the call. */
export interface MotionGate {
  readonly firstRender: boolean;
  readonly reduced: boolean;
  readonly hidden: boolean;
  readonly onOverview: boolean;
}

export interface OverviewMotion {
  /** As the overview draws `next`: the copies of what leaves, each drawn in the items' keyed array at its old place. */
  leaving(prev: OverviewFrame | null, next: OverviewFrame): readonly Ghost[];
  /** In the overview's onDraw `before`: reads where everything is, before the render() that draws the next frame. */
  measure(dom: OverviewDom): void;
  /** In the overview's onDraw `after`, in the same task: starts every move from the places measured, or none. */
  play(prev: OverviewFrame | null, next: OverviewFrame, dom: OverviewDom, gate: MotionGate): void;
  /** In the overview's onWarn, in the task that wrote the warning line's text: starts the glide around it, or none. */
  warn(before: number, after: number, dom: OverviewDom, gate: MotionGate): void;
}

/** The overview's motion. */
export declare function createOverviewMotion(): OverviewMotion;
```

- **A move is `element.animate()` from the old place to the new one**, started in the task of the `render()` that drew
  the new place, as T01-S03 measured it. A ghost is taken out by drawing again without it: its exit's `finish` calls
  `dom.redraw()`.
- **GO TO KEYBOARD drops in from above and leaves upward** (UX-179), never sideways like a Card; the Preact proof's
  sideways move of it MUST NOT be copied.

### 2.16 The page: `departed`

**Knows:** UX-187 to UX-189: a display whose milestone left while it was on screen stays, dimmed under a notice
that counts down from 5; its dot stays, dimmed and labelled `Off the board`; a tap on the notice or the end of the
countdown goes back; a viewer who moved away stays where they are; a milestone that comes back makes it live again.

**MUST NOT know:** what the display showed, how the strip scrolls but by `page.go` and `page.redraw`, or how the
strip and its dots are drawn.

- **The frame draws a departed display's hooks** from `DisplayEntry.departed`: the class `departed` on its
  `section.page`, and the class `gone` and the label `Off the board` on its dot. The frame tests them with a fake
  `Departures`. `departed` draws only the `Notice`, and T04-S02 edits no file of the frame's.

```ts
// page/departed/api.ts — face. A stub by T02-S06; built by T04-S02.
import type { ComponentType } from "preact";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import type { DisplayKey, PageApi } from "../frame/api.ts";

/** One display of the strip. The overview has no milestone. A departed display keeps its last one. */
export interface DisplayEntry {
  readonly key: DisplayKey;
  readonly milestone: Milestone | null;
  readonly departed: boolean;
}

export interface Departures {
  /**
   * The strip after a good poll or a redraw: the overview, the body's milestones, and each departed display still kept.
   */
  next(prev: readonly DisplayEntry[], body: StateBody, viewing: DisplayKey): readonly DisplayEntry[];
  /** The .gone-note on a departed display, above its .back. */
  readonly Notice: ComponentType<{ readonly entry: DisplayEntry }>;
}

/** Keeps the display in view whose milestone leaves the board, counts it down from 5, and takes the viewer back. */
export declare function installDepartures(page: PageApi): Departures;
```

### 2.17 How the page is put together

`page/main.tsx` is the page's composition root, written by T02-S06 and given the overview's install step by T06-S04. It
calls `installAwake`, then `installAlerts` and `installDepartures` and `createOverviewMotion`, then `installOverview`
with the motion and the `#pages` and `#warn` that `index.html` holds, renders the frame into the `#phone` that
`index.html` holds, and starts the poll, all before `DOMContentLoaded`, so that `#warn` is there by then (`page-hooks.md`, "Elements that stay"). The
frame draws:

```text
body
└── #phone
    ├── header            mark and wordmark (frame) · #health (frame) · alerts.Bell (alerts)
    ├── #warn             (frame)
    ├── #pages            (frame), one section.page per DisplayEntry, in order
    │   ├── section.page  <Overview> (overview), with motion
    │   └── section.page  departures.Notice (departed), then <ProjectDisplay> (project)
    └── #dots             (frame)
```

- **A poll that changes nothing on screen replaces nothing** (`page-hooks.md`). Every part draws with keyed
  elements and passes Preact values that compare equal when nothing changed, so that Preact writes nothing. T01-S03
  proves Preact can.
- **Every style sheet is loaded at start** by `index.html`, one for each part that has one (`page/<part>/<part>.css`),
  so that an open page never mixes the files of two releases (UX-268). T02-S06 made each part's sheet, empty but for
  the frame's; T06-S02 removed the two that stayed empty, `awake`'s and `motion`'s.

**The Preact proof's rules bind every page part** (`docs/proofs/preact.md`, "What the page stories MUST know"):

1. **A ghost MUST be in the same keyed array as the items it left, with its old key, at its old place.** In a second
   array Preact makes a new element for it, and the exit plays on a copy that was never on screen.
2. **A breathing element MUST NOT be the one Preact moves.** WebKit starts a CSS animation again when its element is
   moved in the document. GO TO KEYBOARD stays first, and a ghost keeps its old place.
3. **A breath is put on the dot's clock by setting its `startTime`, never its `currentTime`.** WebKit settles a
   `currentTime` set on a pending animation a frame later, and the breath jumps.
4. **The frame draws a poll with Preact's synchronous `render()`, from the poll's own code**, and every part reads
   places around it in the same task, through `PageApi.onDraw` and `PageApi.onWarn`: never through component state,
   hooks or a layout effect, which draw on Preact's own schedule.

## 3. One home for every rule

### 3.1 Rules more than one part touches

| Rule | Its home | Who else uses it, and how |
| --- | --- | --- |
| The wire format, error codes, the API date and its paths | `rules`: `shared/contract.ts` | Every part, as types; `api` and `command` for the paths |
| A report's and a stop's validity, names, ranges, unknown fields | `rules`: `checkReport`, `checkStop` | `api` before the board; `command` before sending, so both refuse alike |
| ASCII case folding and the milestone's key | `rules`: `asciiLower`, `milestoneKey` | `store` for identity (4.3), `metrics` for order (6.9), the page for `DisplayKey` |
| Which lanes are finished, and a milestone's finished and total | `rules`: `finishedOf`, `totalOf` of `shared/lanes.ts` | `store` for a sample, `metrics` for the state and the trend, `command` for its success line |
| The verdict table, `color` and `reason` in `api.md` 6.6's order | `rules`: `verdict` of `shared/verdict.ts` | `metrics` for each milestone's `color` and `reason`; `project` for a red display's call without its ask (UX-249) |
| The limits of names, hours and lanes | `rules`: `LIMITS` | The rules' own messages and the command's help |
| The time one request waits for its answer (`cli.md` 6) | `rules`: `TIMEOUT_MS` of `shared/cli.ts` | `command` for its request, `carry` for each of its requests |
| A JSON object, and a JSON file's text with up to two byte order marks dropped | `rules`: `isRecord`, `decodeUtf8` of `shared/json.ts` | `readConfig`, `checkReport`, `command` for a report file and the server's answers, `carry` for a state body |
| What a report does to the board, duplicates included | `store` | `metrics` reads what it stored; `carry` sends reports and leaves the rest to it |
| Every metric and verdict, and `feed` | `metrics` | `api` returns them; the page draws them and MUST NOT recompute them, but for the call of UX-249, which it asks of `verdict` |
| The thresholds' values | `metrics`: `THRESHOLDS` | The page reads them from `thresholds` in the body (the too-early tile's words, UX-228) |
| The order of checks and every status | `api` | `command` branches on `error` and status, never on `message` |
| Which credential reaches which address | `command` (cli.md 5) | `carry` sends each file's token only to its own url |
| The test clock switch's one value | `rules`: `TEST_CLOCK_ON` of `shared/contract.ts` | `api` compares the switch to it exactly; `local` sets it when asked |
| The server's `needs_me` sentence | `rules`: `needsMeSentence` | `metrics` gives it; `carry` leaves out a `needs_me` equal to it |
| What makes a config file usable | `rules`: `readConfig` of `shared/config.ts` | `command` and `carry` read through it and word its problems; `local` and the suites write files of its shape |
| The breath: its keyframes, timing, depth and resets, and its sync by `startTime`, never `currentTime` | `frame` | `overview` puts `BREATH_CLASS` on GO TO KEYBOARD, keeps it first, and does nothing else to it |
| Drawing a poll: one synchronous `render()`, with places read around it in the same task | `frame`: `PageApi.onDraw`, `PageApi.onWarn` | `overview` registers the hooks; `motion` measures and plays in them |
| A ghost: in the items' keyed array, at its old place | `motion`: `OverviewMotion.leaving` | `overview` draws each where the rule says |
| A departed display's class and its dot's class and label | `frame`, from `DisplayEntry.departed` | `departed` decides which displays are departed |
| The page's clock and every timer | `frame`: `PageApi.now()` | Every part ages a time from the board by it, never by a clock of its own. A local interval between two of the viewer's own actions, such as the bell's 1.5 s (UX-224), is timed with `performance.now()`, which the suite's clock also controls (`page-hooks.md`, "The clock") |
| Durations, times, hours, caps, bins in words; the clock hand | `frame`: `page/kit/` | `overview`, `project`, `departed` |
| What a new ask is, and what asks now | `alerts` | The title count and the chime; the overview's GO TO KEYBOARD reads `color` alone |
| Going to a display, glide or jump | `frame`: `PageApi.go` | `overview`, `project`, `alerts`, `departed` |
| Which displays the strip holds | `departed`: `Departures.next` | `frame` draws what it returns |

### 3.2 `page-hooks.md`'s events, replaced calls and mechanisms

The section is one home in section 6's map; each of its rows is built by the part named here.

| Row | Built by |
| --- | --- |
| `touchstart`, `touchend` on `#pages`; `click` on `#dots button`; `visibilitychange` | `frame` |
| `click` on `#snd`; `statechange` | `alerts` |
| `release` | `awake` |
| `Element.prototype.animate` | `frame` for the health box's fades; `motion` for every move on the overview |
| `Response.prototype.json`, `document.hidden`, `document.visibilityState`, `window.sessionStorage` | `frame` |
| `window.AudioContext`, `window.webkitAudioContext`, `navigator.vibrate` | `alerts` |
| `Navigator.prototype.wakeLock` | `awake` |
| Where it is, the poll, a reload, the clock, a breath, at rest, a change of the health box, reduced motion, a steady poll, the reveal's fade, the typeface, the home bar's room | `frame` |
| A move, a move that waits, a move that has ended, a fade or a move, a Card's move, the cards' glide around the warning line | `motion` |

### 3.3 `brand.md` section 8, row by row

| Rows | Built by |
| --- | --- |
| Status line, wordmark, health box, warning line, display, dots, desktop column | `frame` |
| Bell | `alerts` |
| Cards, Title line, Detail blurb, Card RTR, GO CODE REVIEW line, empty state on the overview | `overview` |
| Off-the-board notice | `departed` |
| Every row of "A project's display", and the empty state there | `project` |

`brand.md` section 5's tokens are `frame`'s, set where `body` reads them (`page-hooks.md`, "The palette"). Its tinted
shades are each built by the part that draws them: the warning line and the boxes by `frame`, the flags by `project`,
the gray and yellow Cards by `overview`.

## 4. The repository, the build and the tests

### 4.1 The layout

2.0's code uses none of the names of 1.0's code folders `src/`, `public/`, `cli/` and `test/`, so that a search for
one never finds 2.0's. Two paths are 1.0's on purpose, because something outside the code names them: `bin/swimcoach`
and `bin/swimcoach.cmd`, which agents run by path (1.0's `README.md`), and `tools/local-service/`, where 1.0's suite
README sends a reader for the local service.

```text
bin/                    swimcoach, swimcoach.cmd                                   command
command/                runCommand, main.ts                                        command
shared/                 contract.ts, config.ts, report-rules.ts, lanes.ts, json.ts, cli.ts, verdict.ts  rules
server/records.ts       the stored records' types                                  store and metrics
server/metrics/         the math and the verdicts                                  metrics
server/access/          the sign-in check                                          access
server/store/           BoardStore and its two adapters                            store
server/worker/          handle, the entry, the Board class                         api
page/main.tsx           the composition                                            frame
page/frame/             the frame                                                  frame
page/kit/               shared words and the clock hand                            frame
page/static/            index.html, manifest, icons                                frame
page/overview/          the overview                                               overview
page/project/           a project's display                                        project
page/alerts/            asks, the bell, the chime, the title                       alerts
page/awake/             the wake lock                                              awake
page/motion/            the overview's moves                                       motion
page/departed/          a departed display                                         departed
tools/local-service/    the local service                                          local
tools/carry-over/       the carry-over                                             carry
tools/build-page.ts     the page's build                                           frame
tools/design-map/       the check of section 6's map                               this card
tools/look-diff/        compares renders with 1.0's (docs/proofs/look.md)          T05-S02
contract/ acceptance/ design/ docs/ third_party/ baseline/ ci/                     T01-S01, copied or its own
package.json, package-lock.json, wrangler.jsonc                                    see 4.2
tsconfig.json, tsconfig.base.json, <area>/tsconfig.json, <area>/tsconfig.test.json see 4.2
dist/                   built, never committed
```

- **Tests sit beside their code**, as `<name>.test.ts`, so a part and its tests move together.
- **A part's faces and the shared files are all another part MAY import from it** (section 1, "Frozen interfaces").
  A part MUST NOT import another part's other files.

### 4.2 The toolchain files

**These are in the repository with this design, and MUST be on `main` before turn 2 starts**, so that no two cards of
turn 2 edit them. A turn 2 card that needs another dependency or setting asks the architect.

- **`package.json`**, one for the repository: `"type": "module"`, `engines.node` 26, the version `2.0.0-dev`, and no
  `bin`: the command is run by its path (`README.md` of 1.0). Each dependency is pinned to its exact latest version on
  the day the file was made, 2026-12-17, and `package-lock.json` holds the rest. Runtime: `commander` 15.1.0, `jose`
  6.3.1, `preact` 11.3.0. Development: `typescript` 7.1.2, `wrangler` 4.176.0, `@cloudflare/workers-types`
  5.20261216.1, `@types/node` 26.6.12, `ajv` 8.20.0. The suites keep their own `acceptance/package.json`.
- **TypeScript** checks with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax`, `erasableSyntaxOnly`, `allowImportingTsExtensions` and `rewriteRelativeImportExtensions`,
  set once in `tsconfig.base.json`: Node runs every `.ts` file as it is, and `tsc` writes `.js` imports where the page
  needs them. Each area has one project for its code, so the code has only the globals it may use: `shared/` none,
  `server/` the Workers types, `command/` and `tools/` (with `ci/`) Node's, `page/` the DOM's with `jsx` `react-jsx` and
  `jsxImportSource` `preact`. `server/`, `page/` and `shared/` each have a second project, `tsconfig.test.json`, that
  adds Node's types for their tests; `command/` and `tools/` check their tests in their one project. A project that
  imports `shared/` includes it, so `shared/` is checked in each. The root `tsconfig.json` refers to all eight, and
  `tsc -b` checks them all; it writes nothing but its records in `dist/tsc/`. An area with no code yet passes.
- **`wrangler.jsonc`** holds every setting of the deployed 1.0, as the keeper read them on 2026-12-17. One Worker
  named `swimcoach`, because the swap deploys 2.0 over 1.0 under its name, and an environment `test` named
  `swimcoach-test`. `main` is `server/worker/index.ts`, `workers_dev` is on, and `observability` is enabled. The
  static assets are in `dist/page`, at the top level only, bound as `ASSETS`, with `run_worker_first` on, so that the
  Worker, and its Access check, sees every request before any file is served. The Durable Object class `Board` is
  bound as `BOARD` and MUST be declared the way the deployed 1.0 declares it, which the swap proof (T01-S04) found:
  through `exports`, as `"Board": { "type": "durable-object", "storage": "sqlite" }`, at the top level and again in
  `env.test`, and with no `migrations` array. Cloudflare never lets a Worker deployed with `exports` go back to
  migrations, and reconciles a deploy without the entry against an empty config. `compatibility_date` follows 1.0's
  rule: the date of the `workerd` the pinned `wrangler` brings (`npx workerd --version`), 2026-12-16 today, and MUST
  NOT be later. There is no placement, limit, route or secret.
- **The vars are the Access settings, which are not secret.** `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set at the
  top level and again in `env.test`, which has its own AUD tag; `env.test` also sets `SWIMCOACH_TEST_CLOCK` to `on`,
  which is `TEST_CLOCK_ON`. Vars are not inherited, and a deploy replaces them: **a deploy without the two Access
  settings fails closed**, and every request gets `401` (`api.md` 2). The production configuration MUST NOT define
  `SWIMCOACH_TEST_CLOCK` (`api.md` 9).
- **Nothing deploys from this repository before the swap.** CI MUST NOT have a deploy job before turn 8: a deploy
  from here would replace production. **Before turn 8 the keeper MUST compare the whole of `wrangler.jsonc` with
  production's live version record**, and with `swimcoach-test`'s, and the architect corrects this file first if they
  differ.
- **Scripts**, with these names:

| Script | Runs |
| --- | --- |
| `check` | `tsc -b`, every unit test (`node --test` over the `*.test.ts` of `shared/`, `server/`, `command/`, `page/`, `tools/` and `ci/`), `node tools/design-map/check.ts`, and the suites' selftest |
| `build` | `node tools/build-page.ts` |
| `acceptance:api` | `npm run build && node tools/local-service/run.ts --test-clock -- node acceptance/api/run.ts --suite full`, then the same without the test clock and with `--suite clock-free` |
| `acceptance:cli` | `npm run build && node tools/local-service/run.ts -- node acceptance/cli/run.ts --command node --command command/main.ts` |
| `acceptance:ui` | `npm run build && node acceptance/ui/run.ts --local dist/page` |
| `acceptance:live` | `npm run build && node tools/local-service/run.ts -- node acceptance/live/run.ts --command node --command command/main.ts` |

Lint and format are the repository card's choice, and every part follows them.

### 4.3 The build

**Only the Worker is bundled, and only because a deploy needs it.**

- **The command and the tools are not built.** Node 26 runs their TypeScript as it is, with Commander from
  `node_modules`.
- **The page is not bundled.** `tools/build-page.ts` runs `tsc -p page --noEmit false --composite false --declaration
  false --rootDir . --tsBuildInfoFile null --outDir dist/page/js` to write one `.js` module for each source file into
  `dist/page/js/page/` and `dist/page/js/shared/`, copies `page/static/` and each part's style sheet, for the parts that
  have one, into `dist/page/`, the typeface from `third_party/inter/` to `dist/page/fonts/`, and Preact's own ES module
  files to `dist/page/js/vendor/`. `index.html` holds an import map from `preact`, `preact/hooks` and
  `preact/jsx-runtime` to those files, and loads `/js/page/main.js` as a module, which imports every other module at
  start (UX-268). Every path is on the page's own origin (`page-hooks.md`, "Where it is").
- **The page's paths are named once, in `shared/page-files.ts`:** the forms of a page file's path (section 2.6), the
  typeface's one file and `index.html`. Its face is `INDEX_FILE`, `FONT_FILE`, `FONT_PATH`, `PAGE_FILE_FORMS` and
  `isPageFile(path)`. The Worker's `routeOf` answers a page file by that list, and the build MUST fail when it writes
  any file but `index.html` that the list does not take, so that a file the build writes is never a `404`. The list
  MUST take exactly the paths the forms took at `d335e32`, which `handle.test.ts` proves over some 9,000 paths, so
  that every path answers as it did and every other path is the same `404`. A style sheet MUST name the typeface by
  its path there, `/fonts/InterVariable-latin.woff2`; the build fails when none does.
- **The build writes only the modules the page loads.** tsc writes a module for every file of `page/` and `shared/`,
  and the build deletes each one `main.js` does not import, directly or not, such as `shared/config.ts` and
  `shared/report-rules.ts`, which only the command and the Worker use. A `GET` of one is then `404 not_found`, as of
  any name the build does not write. The list stays forms, not the build's file names, because a path a form takes
  is `405` to a method but `GET` while any other path is `404` (section 2.6); a list of files would move those.
- **`index.html` preloads every module the page loads**, so that the browser asks for them all at once instead of one
  import at a time: a `<link rel="modulepreload">` for each module `main.js` imports, directly or not, found by
  reading the built modules' static imports. The build fails on a dynamic one.
- **Every preloaded module MUST be asked for by its version**, `<path>?v=<the first 16 hexadecimal digits of the
  SHA-256 of its bytes>`: the module script's `src`, an import map entry for every other module, and each preload.
  WebKit runs a preloaded module that it already holds on a reload without asking the server, so a plain path would
  let a load after a release run the last release's modules (measured 2026-12-18 by localswim #0146,
  [`docs/proofs/real-address.md`](proofs/real-address.md), "Fewer round trips"). `index.html` is asked for on every
  load and names each version, so a load after a release gets that release's files, as UX-268 asks. The paths stay
  those of section 2.6: the Worker routes by the path alone.
- **The typeface MUST NOT be preloaded or versioned.** A preload under its plain path would be reused as a module is,
  and the browser suite's UX-107 case holds every font request by a path that ends in `.woff2`, which a version
  escapes: with one, that case failed. The frame's sheet asks for it by its plain path, as the page did before.
- **The Worker is bundled by Wrangler**, when it runs locally and when it deploys, as every Worker is. No other
  bundler is used.
- **`dist/page` is what both the Worker and the browser suite serve.** The suite's `--local dist/page` reads the same
  files the Worker would.

### 4.4 Testing each part on its own

| Part | Its own tests | The suite that proves it whole |
| --- | --- | --- |
| `rules` | `node:test`: each rule shown to refuse; `readConfig` given each problem and a good file; `needsMeSentence` at 0, 1 and more; every schema example and a generated set of good and bad bodies get the same verdict from `checkReport` and from Ajv over `report.schema.json`; `verdict` over every combination of what `api.md` 6.6 reads, the golden fixtures and the state examples | API and command suites |
| `metrics` | `node:test`: all 39 golden fixtures within `1e-9`, each state example's verdicts, the order, `spark`'s steps, `feed` | API suite's golden cases |
| `access` | `node:test` with keys made by `jose`: each rule of `api.md` 2 shown to pass, and to fail when only that rule is broken | None can reach it (`api.md` 2) |
| `store` | `node:test` over `node:sqlite` through `Sql`: every step of `api.md` 4.3, 4.4, 5 and 10, and the 409 | API suite |
| `api` | `node:test` of `handle` with a fake `BoardPort`, `AccessCheck` and assets: the order of checks, every error, `Allow`, `Cache-Control`, the test clock's switch with every value `api.md` 9 lists | API suite, 105 and 41 |
| `command` | `node:test` of `runCommand` with a fake `CommandIo` | Command suite, 56, against 1.0's service and then 2.0's |
| `local` | `node:test` that starts the stand-in Worker of `tools/local-service/stand-in/` through it: no token, a wrong one, the right one, the switch off and on, the assets folder made | Every suite runs through it |
| `carry` | `node:test` between two stand-in services | Two local 1.0 services (the plan's proof) |
| `frame` | `node:test` of its pure modules: the health state, reading an answer, the reload records, `page/kit/`'s words | Its browser cases |
| `overview` | `node:test` of `overviewModel` and `slotGeometry` | Its browser cases |
| `project`, `alerts`, `awake`, `departed` | `node:test` of any pure module the card makes | Their browser cases |
| `motion` | `node:test` of its plan: which thing moves where, in which phase | Its browser cases |

- **A page part's browser cases run on the built page** with `node acceptance/ui/run.ts --local dist/page`. In turns 2
  to 4 they MAY be narrowed with `--cases` to a module that lists the cases of the part's ledger rows; from turn 5 on
  the suite runs whole (section 4.5). The suite answers the page's polls itself, so no server is needed. On this host every WebKit run MUST be wrapped in `dev/webkit-slot.sh`
  (`AGENTS.md`, "The host").
- **A pure module of the page is `.ts`, not `.tsx`, and imports no DOM**, so Node tests it as it is.
- **Each part's tests MUST NOT run another part's code**, but `shared/` and `page/kit/words.ts`. They MAY import
  another part's types.

### 4.5 CI and the suites

**CI's jobs, `check` and `windows`, belong to no card, so no card edits `.github/workflows/ci.yml`, with two exceptions:
T03-S02, Windows in CI (localswim #0129), added the `windows` job, and T05-S02, The look (localswim #0139), took the
claims step out and made CI run every suite whole. `main` requires both jobs.** Beside T01-S01's steps, `check` runs, in
this order: a root `npm ci`, `npx tsc -b`, `node --test` over the unit tests, `node tools/design-map/check.ts`, then
every suite whole, with no narrowing: `npm run acceptance:api`, `npm run acceptance:cli`, WebKit's install (`npx
--prefix acceptance playwright install --with-deps webkit`), `npm run acceptance:ui` and `npm run acceptance:live`
(section 4.2, "Scripts"). `windows` runs the command suite whole, 56 of 56, through `bin\swimcoach.cmd` in cmd and the
local service.

- **From turn 5 (localswim #0138) on, CI MUST run every suite whole.** A case that fails fails the pull request.
- **On this host, a run of the browser suite or the live suite MUST go through `dev/webkit-slot.sh`** (`AGENTS.md`,
  "The host"), for example `dev/webkit-slot.sh npm run acceptance:ui`. CI's runners need no slot.

**In turns 2 to 4 CI ran only the claimed cases**, while the parts were being built, so that a case nobody had made pass
yet did not fail every pull request. Each card listed the suite cases its part made pass in a claims file of its own,
`ci/claims/<part>.json` (for example `{ "api": ["API-010"], "ui": ["UX-058", "UX-059"], "cli": false, "live": false }`),
and one step, `node ci/run-claims.ts`, ran exactly those cases, narrowing the API suite and the browser suite with their
own `--cases` flags. The `windows` job ran the command suite once a part had claimed it. T05-S02 removed `ci/claims/`,
`ci/run-claims.ts` and the step, and they are in the history of `main` before it.

## 5. Where 2.1's push would go

**Nothing of this is built in 2.0.** 2.1 brings its own ledger rows, contract and cases (vision section 8). What 2.0
does is keep three places where push would join, so that 2.1 adds a part rather than reshapes one.

1. **The server can make a state body at any time, not only for a request.** `buildState(records, now)` is pure, and
   the `Board` Durable Object is the only writer, so it knows every change at the moment it is made. 2.1 would add a
   route under a new API date (`api.md`, Versioning) that the `Board` object answers with a stream of bodies: one at
   each report and stop, and one when time alone changes the body, at the next `stale` or `feed` boundary, since a
   card goes silent with no report arriving (vision section 6).
2. **Every part of the page takes the board from one place.** The frame's poll is the only reader of the server, and
   every other part hears of a new body through `PageApi.onGoodPoll`. 2.1 would replace the poll's loop with a stream
   reader that delivers the same bodies through the same call. What LIVE, OFFLINE and SIGN IN mean then is the frame's
   alone to change, by 2.1's ledger rows.
3. **The cost stays open.** Nothing in 2.0 holds a connection open, so 2.1 is free to choose how long a stream lives
   and when the object can hibernate (`concept.md` section 8, item 14: an open stream all day uses most of the
   account's included duration).

## 6. The map

**The table maps each section and each live row to the part whose code makes it true.** Where a ledger row draws a
verdict the server computes, its home is the page part that draws it, and the verdict's own home is the `api.md`
section in the first table. `copy` is a section that binds no code of 2.0: history, an index, or a rule for agents.

`node tools/design-map/check.ts` reads the contract's sections (every `##` and `###` heading of `contract/README.md`,
`api.md`, `cli.md`, `page-hooks.md` and `fixtures/README.md`, and each `*.schema.json`), the ledger's live rows (those
whose V1 cell starts with `Yes`), and the two tables below, and fails unless every one is mapped exactly once to a part
of section 2.1.

### 6.1 The contract

<!-- design-map:contract:start -->

| File | Section | Part |
| --- | --- | --- |
| `contract/README.md` | Index | `copy` |
| `contract/README.md` | Examples and the schema each one validates against | `copy` |
| `contract/README.md` | How the examples were validated | `copy` |
| `contract/README.md` | What V2 MUST reproduce | `copy` |
| `contract/README.md` | Decided in this contract | `copy` |
| `contract/README.md` | Open for Terry | `copy` |
| `contract/README.md` | For the Lead | `copy` |
| `contract/api.md` | 1. Conventions | `api` |
| `contract/api.md` | 2. Authentication | `access` |
| `contract/api.md` | 3. Routes | `api` |
| `contract/api.md` | Versioning | `api` |
| `contract/api.md` | 4. POST /api/2026-12-15/report | `api` |
| `contract/api.md` | 4.1 Body | `rules` |
| `contract/api.md` | 4.2 Validation | `api` |
| `contract/api.md` | 4.3 Identity: which milestone a report belongs to | `store` |
| `contract/api.md` | 4.4 What a report does | `store` |
| `contract/api.md` | 4.5 Response | `api` |
| `contract/api.md` | 4.6 Rules for senders | `copy` |
| `contract/api.md` | 5. POST /api/2026-12-15/stop | `store` |
| `contract/api.md` | 6. GET /api/2026-12-15/state | `metrics` |
| `contract/api.md` | 6.1 Top level | `metrics` |
| `contract/api.md` | 6.2 Per milestone: stored and counted | `metrics` |
| `contract/api.md` | 6.3 metrics: the math, computed the same way whatever the card shows | `metrics` |
| `contract/api.md` | 6.4 needs_me | `metrics` |
| `contract/api.md` | 6.5 mode: decision D1 | `metrics` |
| `contract/api.md` | 6.6 color and reason: first match wins | `rules` |
| `contract/api.md` | 6.7 feed: the health box | `metrics` |
| `contract/api.md` | 6.8 thresholds | `metrics` |
| `contract/api.md` | 6.9 spark, ordering and the day boundary | `metrics` |
| `contract/api.md` | 6.10 What the mock read, and where it lives now | `copy` |
| `contract/api.md` | 7. GET /healthz and GET / | `api` |
| `contract/api.md` | 8. Errors | `api` |
| `contract/api.md` | 9. Time control for tests | `api` |
| `contract/api.md` | 10. Retention | `store` |
| `contract/cli.md` | 1. Synopsis | `command` |
| `contract/cli.md` | Short forms | `command` |
| `contract/cli.md` | 2. swimcoach report | `command` |
| `contract/cli.md` | 3. swimcoach stop | `command` |
| `contract/cli.md` | 4. Output and exit codes | `command` |
| `contract/cli.md` | The words V1 prints | `command` |
| `contract/cli.md` | 5. Configuration and the token file | `command` |
| `contract/cli.md` | 6. HTTP behavior | `command` |
| `contract/cli.md` | 7. Windows | `command` |
| `contract/cli.md` | 8. What the agent sends, and when | `copy` |
| `contract/page-hooks.md` | Reading the tables | `frame` |
| `contract/page-hooks.md` | Elements that stay | `frame` |
| `contract/page-hooks.md` | The document | `frame` |
| `contract/page-hooks.md` | The Status line | `frame` |
| `contract/page-hooks.md` | The displays | `frame` |
| `contract/page-hooks.md` | The overview | `overview` |
| `contract/page-hooks.md` | A project display | `project` |
| `contract/page-hooks.md` | The palette | `frame` |
| `contract/page-hooks.md` | Events the suite sends | `frame` |
| `contract/page-hooks.md` | Browser calls the suite replaces | `frame` |
| `contract/page-hooks.md` | Mechanisms | `frame` |
| `contract/page-hooks.md` | How the list is held | `copy` |
| `contract/fixtures/README.md` | Format | `metrics` |
| `contract/fixtures/README.md` | How the lanes reach the prototype | `metrics` |
| `contract/fixtures/README.md` | Expected keys | `metrics` |
| `contract/fixtures/README.md` | The frozen keys | `metrics` |
| `contract/fixtures/README.md` | Keys this generator added | `metrics` |
| `contract/fixtures/README.md` | The scenarios | `metrics` |
| `contract/fixtures/README.md` | Regenerate | `copy` |
| `contract/fixtures/README.md` | Open for Terry | `copy` |
| `contract/fixtures/README.md` | Notes for the Lead | `copy` |
| `contract/fixtures/README.md` | What survives into V2 | `metrics` |
| `contract/schemas/report.schema.json` | The whole schema | `rules` |
| `contract/schemas/state.schema.json` | The whole schema | `metrics` |

<!-- design-map:contract:end -->

- **`api.md` section 9's `409 clock_went_backward`** is decided inside `store`'s atomic step, because only the store
  knows the milestone's `updated_at`; the rest of section 9 is `api`'s.
- **`page-hooks.md` "The displays"** includes the departed display's hooks. The frame draws `section.page.departed`
  and `#dots button.gone` from `DisplayEntry.departed`, and `departed` draws `.gone-note` (section 2.16). Section 3.2
  gives the rows of "Events", "Browser calls" and "Mechanisms" to their parts.

### 6.2 The UX ledger's live rows

<!-- design-map:ledger:start -->

| Row | Part | What |
| --- | --- | --- |
| UX-002 | `frame` | The Status line on a project display |
| UX-004 | `frame` | The wordmark's two colors |
| UX-012 | `frame` | STALE |
| UX-013 | `frame` | The STALE warning line's duration |
| UX-019 | `frame` | Recovery after OFFLINE |
| UX-027 | `overview` | Every slot the same height |
| UX-030 | `overview` | The Detail blurb's lines |
| UX-031 | `overview` | The Cards' order and Title line |
| UX-032 | `overview` | A Card never changes place |
| UX-035 | `overview` | A red project |
| UX-038 | `overview` | Yellow: running late |
| UX-040 | `overview` | Yellow: toss-up |
| UX-042 | `overview` | Green |
| UX-043 | `overview` | The green fill |
| UX-044 | `overview` | No Backlog or Blocked |
| UX-046 | `overview` | Five looks side by side |
| UX-047 | `overview` | GO TO KEYBOARD |
| UX-048 | `overview` | Red names joined by a middle dot |
| UX-049 | `overview` | Red names that do not fit |
| UX-051 | `overview` | Red projects leave the list |
| UX-052 | `overview` | The rest keep their order |
| UX-054 | `overview` | A tap on GO TO KEYBOARD |
| UX-055 | `project` | The full ask on the display |
| UX-056 | `overview` | GO TO KEYBOARD never grows |
| UX-057 | `frame` | The hand at 12 |
| UX-058 | `frame` | The hand at 1:30 |
| UX-059 | `frame` | The hand at 3 |
| UX-060 | `frame` | The hand at 4:30 |
| UX-061 | `frame` | The hand at 6 |
| UX-062 | `frame` | Up above, down below |
| UX-064 | `overview` | The RTR in the same place on every Card |
| UX-067 | `overview` | Matching side margins |
| UX-068 | `overview` | The Title line's size and ellipsis |
| UX-069 | `overview` | The Detail blurb's size and indent |
| UX-072 | `frame` | A good poll restarts both breaths |
| UX-074 | `frame` | GO TO KEYBOARD breathes only while LIVE |
| UX-075 | `frame` | No breath and no fade under reduced motion |
| UX-076 | `frame` | The breaths stay in phase |
| UX-077 | `project` | Back link, then name |
| UX-078 | `project` | The large RTR |
| UX-079 | `project` | The trend and the call in words |
| UX-080 | `project` | The hand's reach in the hero |
| UX-081 | `project` | The needs-you flag |
| UX-082 | `project` | The stale-agent flag |
| UX-086 | `project` | The Lands tile |
| UX-091 | `project` | The footer |
| UX-092 | `project` | A done display |
| UX-095 | `project` | The 100% bar |
| UX-096 | `project` | No Backlog or Blocked lanes |
| UX-097 | `project` | No empty Needs Terry lane |
| UX-098 | `project` | Needs Terry red only with a ticket |
| UX-099 | `project` | Done lanes on green displays |
| UX-100 | `project` | Done lanes on yellow displays |
| UX-101 | `project` | Done lanes on red, gray and done displays |
| UX-102 | `project` | No stranded word in a caption |
| UX-104 | `frame` | The typeface blocks |
| UX-105 | `frame` | The fade-in |
| UX-106 | `frame` | No layout jump |
| UX-107 | `frame` | Revealed after 3 s without the font |
| UX-108 | `frame` | No fade-in under reduced motion |
| UX-110 | `frame` | A poll changes only what changed |
| UX-113 | `frame` | The overview first, its dot square |
| UX-114 | `frame` | One dot per milestone |
| UX-115 | `overview` | A tap on a Card |
| UX-116 | `project` | A tap on All projects |
| UX-117 | `frame` | Swipe left |
| UX-118 | `frame` | Swipe right |
| UX-119 | `frame` | A tap on a dot |
| UX-120 | `frame` | No wrap from the overview |
| UX-121 | `frame` | No wrap from the last display |
| UX-122 | `frame` | A display scrolls; the Status line stays |
| UX-123 | `frame` | The dots on every display |
| UX-124 | `frame` | A poll holds the viewer in place |
| UX-126 | `alerts` | The chime |
| UX-127 | `alerts` | The jump to the overview |
| UX-128 | `alerts` | No vibration API, no error |
| UX-130 | `alerts` | Alerts off |
| UX-131 | `overview` | A small block's Card |
| UX-138 | `frame` | No STALE when every project is done |
| UX-140 | `project` | A small block's display |
| UX-141 | `overview` | The 3/6 grid |
| UX-142 | `overview` | More than six slots scroll |
| UX-143 | `overview` | GO TO KEYBOARD takes a slot |
| UX-144 | `overview` | The measured Card display area |
| UX-145 | `overview` | The Card's RTR size |
| UX-146 | `overview` | The hand 16 px from the edge |
| UX-147 | `overview` | The slot mode before first paint |
| UX-148 | `overview` | A silent agent alone |
| UX-149 | `overview` | First match wins |
| UX-151 | `overview` | A small block's colors |
| UX-153 | `frame` | The desktop column |
| UX-154 | `frame` | SIGN IN |
| UX-155 | `project` | A hero with no large RTR |
| UX-163 | `frame` | The home-screen name |
| UX-164 | `frame` | Standalone from the home screen |
| UX-166 | `frame` | The home-screen icon |
| UX-167 | `project` | The Work bar's color |
| UX-168 | `project` | Three lanes on green and yellow |
| UX-169 | `project` | A lane's row and bar |
| UX-170 | `overview` | Inside a Card at its minimum |
| UX-171 | `frame` | No sign-in page from the icon |
| UX-172 | `frame` | The dots at the home bar |
| UX-173 | `overview` | A done milestone takes no slot |
| UX-174 | `overview` | Done ranks above red |
| UX-175 | `overview` | The GO CODE REVIEW line |
| UX-176 | `overview` | Nothing running |
| UX-177 | `motion` | A Card slides in |
| UX-179 | `motion` | GO TO KEYBOARD drops in and retracts |
| UX-180 | `motion` | The GO CODE REVIEW line rises and sinks |
| UX-181 | `motion` | Three phases |
| UX-185 | `frame` | The displays' gray eases |
| UX-187 | `departed` | A display whose project left |
| UX-188 | `departed` | The countdown ends |
| UX-189 | `departed` | The project comes back |
| UX-190 | `motion` | When nothing on the overview moves |
| UX-191 | `alerts` | The bell |
| UX-192 | `frame` | The Status line's layout |
| UX-194 | `frame` | Every time on the page |
| UX-195 | `frame` | A long OFFLINE fits |
| UX-200 | `frame` | A tap on the mark or wordmark |
| UX-201 | `frame` | 34 px parts on one line |
| UX-202 | `frame` | Where the Card display area starts |
| UX-203 | `frame` | LIVE |
| UX-205 | `frame` | OFFLINE |
| UX-206 | `frame` | LIVE when all are done |
| UX-207 | `frame` | LIVE when none is tracked |
| UX-208 | `frame` | No clock |
| UX-209 | `frame` | The mark and wordmark's sizes |
| UX-211 | `frame` | The breaths in step |
| UX-213 | `awake` | The wake lock on the phone |
| UX-216 | `frame` | Telling the iPad apart |
| UX-217 | `awake` | The wake lock on the iPad |
| UX-219 | `overview` | The 4/9 grid |
| UX-220 | `frame` | The iPad's scale |
| UX-221 | `frame` | The iPad sideways |
| UX-222 | `alerts` | Alerts on at every load |
| UX-223 | `alerts` | Sound after a tap |
| UX-224 | `alerts` | The dimmed bell |
| UX-225 | `overview` | Yellow: stalled |
| UX-226 | `project` | The chance tile |
| UX-227 | `project` | The RTR tiles |
| UX-228 | `project` | The too-early tile |
| UX-229 | `project` | Work against time |
| UX-231 | `project` | Tickets waiting on Terry |
| UX-232 | `frame` | The poll every 5 s |
| UX-233 | `frame` | The LIVE dot's breath |
| UX-234 | `frame` | What LIVE needs |
| UX-235 | `motion` | The warning line and the cards' glide |
| UX-236 | `frame` | A retired API date |
| UX-237 | `alerts` | What a new ask is |
| UX-238 | `alerts` | Asks open at load are silent |
| UX-239 | `alerts` | One chime, one jump |
| UX-240 | `project` | The chance from 1% to 99% |
| UX-241 | `project` | The chart's scale |
| UX-242 | `project` | The chart's cap and labels |
| UX-243 | `project` | Before the second sample |
| UX-244 | `frame` | An unreadable milestone fails the poll |
| UX-245 | `alerts` | The tab's title |
| UX-246 | `frame` | The arrow keys |
| UX-247 | `frame` | Hidden until ready |
| UX-248 | `frame` | A poll on return to view |
| UX-249 | `project` | A red display's hero |
| UX-250 | `motion` | A Card leaves |
| UX-251 | `motion` | No move while hidden |
| UX-255 | `frame` | One swipe, one display |
| UX-256 | `frame` | How moving feels |
| UX-257 | `frame` | The warning line's words |
| UX-258 | `project` | The tiles' words |
| UX-259 | `project` | The rest of a display's words |
| UX-260 | `frame` | What a screen reader hears |
| UX-261 | `frame` | How a duration reads |
| UX-262 | `project` | A project display's sizes |
| UX-263 | `frame` | The frame's and overview's sizes |
| UX-264 | `project` | The tinted shades |
| UX-265 | `project` | A red display's red |
| UX-266 | `alerts` | The chime's tones |
| UX-267 | `frame` | How deep the breaths are |
| UX-268 | `frame` | The page's own files |
| UX-270 | `overview` | Gray: too early |
| UX-271 | `project` | RTR today |
| UX-272 | `frame` | A poll never fades or flashes |
| UX-273 | `project` | Over and under budget |
| UX-274 | `frame` | The health box fades |
| UX-275 | `frame` | Nothing in the Status line moves without cause |
| UX-276 | `overview` | Gray: agent silent |
| UX-277 | `overview` | No red: row one is the first Card |
| UX-280 | `alerts` | Asks only while red |
| UX-281 | `frame` | No glide under reduced motion |
| UX-282 | `frame` | How a cap reads |
| UX-283 | `project` | The stale-agent flag's words |

<!-- design-map:ledger:end -->

- **Rows that span parts** have one home and lean on others: UX-260 is `frame`'s, and the bell's labels in it are
  also UX-224's, which is `alerts`'; UX-263 is `frame`'s, and section 3.3 gives each of its `brand.md` rows to its
  part; UX-264 is `project`'s, and the warning line's tint in it is built by `frame`; UX-276's hero words are drawn
  by `project` with `page/kit/`.
- **Rows that only a device can prove** (UX-163, UX-164, UX-166, UX-171, UX-172, UX-255, UX-256) are `frame`'s to
  build, and Terry's device check proves them (plan, turn 6).
