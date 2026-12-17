// The made-up board behind the reference renders (reference.ts). The numbers are the contract examples',
// so a swimcoach server worked them out; every project name and every ask is invented here, because the
// examples carry the names of real projects.
import assert from "node:assert/strict";
import type { UiContext } from "../types.ts";

type Json = Record<string, unknown>;

/** When every render's page opens, and where: 3:10pm in New York, on a date with no meaning. */
const MOMENT = {
  startMs: Date.parse("2027-03-03T15:10:00-05:00"),
  timeZone: "America/New_York",
} as const;

const SECONDS_PER_MINUTE = 60;
const STALLED_MINUTES = 52;

/** One invented milestone: the example it takes its numbers from, its name, and what it changes. */
interface Member {
  readonly example: string;
  readonly project: string;
  readonly name: readonly [project: string, milestone: string];
  readonly patch?: (m: Json) => Json;
}

/** The cast, by what each shows. The names keep the server's order: A to Z. */
const CAST = {
  early: { example: "afternoon", project: "auth-refresh", name: ["acorn-press", "M3"] },
  tossUp: { example: "afternoon", project: "docs-site", name: ["birch-canoe", "T02"] },
  green: { example: "afternoon", project: "FGA", name: ["cedar-lantern", "T04"] },
  done: { example: "afternoon", project: "localswim V2", name: ["driftwood-radio", "T06"] },
  late: { example: "afternoon", project: "mobile-onboarding", name: ["lighthouse-keeper", "M12"] },
  red: {
    example: "afternoon",
    project: "search-index",
    name: ["paper-kite", "T03"],
    patch: () => ({ needs_me: "Pick the ferry timetable: summer or winter" }),
  },
  flat: { example: "allgreen", project: "docs-site", name: ["quiet-river", "T02"] },
  silent: { example: "silent", project: "mobile-onboarding", name: ["saltwater-taffy", "M1"] },
  up: {
    example: "allgreen",
    project: "localswim V2",
    name: ["tin-whistle", "T06"],
    patch: (m) => ({ metrics: withTrend(m, "up", 0.12) }),
  },
  small: { example: "small-blocks", project: "dotfiles", name: ["umbrella-stand", "M1"] },
  smallOver: { example: "small-blocks", project: "flickr-sync", name: ["velvet-mitten", "T01"] },
  stalled: {
    example: "afternoon",
    project: "FGA",
    name: ["walnut-drawer", "T05"],
    patch: (m) => ({
      color: "yellow",
      reason: "stalled",
      stalled: true,
      active_minutes_since_move: STALLED_MINUTES,
      last_move_at: Number(m.updated_at) - STALLED_MINUTES * SECONDS_PER_MINUTE,
      metrics: withTrend(m, "down", -0.11),
    }),
  },
  doneToo: { example: "alldone", project: "docs-site", name: ["yarn-basket", "T02"] },
} as const satisfies Record<string, Member>;

type Role = keyof typeof CAST;

/** A milestone's metrics with another trend, where the examples have no such hand. */
function withTrend(m: Json, bin: string, delta: number): Json {
  const metrics = m.metrics as Json;
  return { ...metrics, trend_bin: bin, trend: { ...(metrics.trend as Json), delta } };
}

/** The Title line of a role, as its Card and its display show it. */
function titleOf(role: Role): string {
  return CAST[role].name.join(" ");
}

function milestoneOf(ctx: UiContext, role: Role): Json {
  const member: Member = CAST[role];
  const found = (ctx.example(member.example).milestones as Json[]).find(
    (m) => m.project === member.project,
  );
  assert.ok(found, `The ${member.example} example has no milestone for ${member.project}.`);
  const [project, milestone] = member.name;
  return { ...found, project, milestone, ...member.patch?.(found) };
}

/** A state body with these roles, sorted as the server sorts them. */
function boardOf(ctx: UiContext, roles: readonly Role[]): Json {
  const body = ctx.example("afternoon");
  body.milestones = roles
    .map((role) => milestoneOf(ctx, role))
    .sort((a, b) => String(a.project).localeCompare(String(b.project), "en"));
  return body;
}

/** The body the server would give once nobody had reported for `minutes`: STALE, its cards silent. */
function unheard(body: Json, minutes: number): Json {
  const seconds = minutes * SECONDS_PER_MINUTE;
  const out = structuredClone(body);
  out.last_report_at = Number(out.last_report_at) - seconds;
  out.feed = "stale";
  for (const m of out.milestones as Json[]) {
    for (const key of ["first_report_at", "updated_at", "last_move_at"]) {
      m[key] = Number(m[key]) - seconds;
    }
    m.spark = (m.spark as [number, number][]).map(([t, v]) => [t - seconds, v]);
    if (m.color !== "done") {
      m.stale = true;
      if (m.color !== "red") {
        m.color = "gray";
        m.reason = "silent";
      }
    }
  }
  return out;
}

export type { Json, Role };
export { boardOf, MOMENT, titleOf, unheard };
