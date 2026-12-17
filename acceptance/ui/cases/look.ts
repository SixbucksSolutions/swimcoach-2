// What V1 looks like and says where no other case asserted it (localswim #0096): the colors of the warning
// line, the two flags and a red display, how deep the breaths are, and a few words. Every expected value is
// written here as docs/brand.md gives it, never read from the page. The sizes are compared by eye, with
// the reference renders (design/v1-reference/).
import assert from "node:assert/strict";
import type { Locator } from "playwright";
import type { UiCase, UiContext } from "../types.ts";
import { board, near, openWith, pick, pollOnce, withBin } from "./overview-kit.ts";
import { probe } from "./overview-probe.ts";
import {
  displayOf,
  edit,
  mapAll,
  milestones,
  plain,
  showProject,
  style,
  tapDot,
  titleOf,
} from "./project-support.ts";

/** docs/brand.md section 5, "Tinted shades": each part's ground, border and text. */
const TINTS = {
  warning: ["#3b1408", "#fb923c", "#fed7aa"],
  ask: ["#2a1215", "#f87171", "#fecaca"],
  silent: ["#231c10", "#7c5e10", "#fde68a"],
} as const;
/** --bad, docs/brand.md section 5. */
const BAD = "#f87171";
/** Each trend bin and what a screen reader calls its clock hand. */
const HANDS = [
  ["sharp_up", "Sharp up"],
  ["up", "Up"],
  ["flat", "Flat"],
  ["down", "Down"],
  ["sharp_down", "Sharp down"],
] as const;
const SILENT_SECONDS = 1800;
const DOT_PX = 8;
const EN_DASH = String.fromCharCode(0x20_13);

/** A hex color as `getComputedStyle` reports it. */
function rgb(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  // biome-ignore lint/suspicious/noBitwiseOperators: a hex color is three bytes.
  return `rgb(${value >> 16}, ${(value >> 8) & 255}, ${value & 255})`;
}

/** An element's ground, border and text, as painted. */
async function tintOf(loc: Locator): Promise<string[]> {
  return await Promise.all([
    style(loc, "backgroundColor"),
    style(loc, "borderTopColor"),
    style(loc, "color"),
  ]);
}

/** Both breaths at one point of their cycle, as the viewer sees them. */
interface Depth {
  readonly opacity: number;
  /** The dot's width on screen, in px: its scale shows here however the page sets it. */
  readonly width: number;
  /** The slot's filter, such as "brightness(1.18)". */
  readonly filter: string;
}

/** Stops both breaths `at` ms into the cycle and looks, in one page task. */
function depthSource(at: number): string {
  return `(() => {
    const dot = q("#health i");
    const slot = gtk();
    for (const e of [dot, slot]) { const b = breath(e); b.pause(); b.currentTime = ${at}; }
    return { opacity: num(cs(dot).opacity), width: box(dot).w, filter: cs(slot).filter };
  })()`;
}

/** How much a filter brightens: 1 when it does nothing. */
function brightness(filter: string): number {
  if (filter === "none") {
    return 1;
  }
  const amount = /^brightness\((?<amount>[\d.]+)\)$/u.exec(filter)?.groups?.amount;
  assert.ok(amount, `The slot's filter only brightens: "${filter}".`);
  return Number(amount);
}

/** What a screen reader calls each dot, left to right. */
async function dotNames(ctx: UiContext): Promise<(string | null)[]> {
  return await mapAll(ctx.page.locator("#dots button"), (dot) => dot.getAttribute("aria-label"));
}

const lookCases: UiCase[] = [
  {
    ids: ["UX-264"],
    title: "The warning line has its own dark orange ground, orange border and pale text",
    async run(ctx) {
      await openWith(ctx, ctx.example("stale"));
      assert.deepEqual(await tintOf(ctx.page.locator("#warn")), TINTS.warning.map(rgb));
    },
  },
  {
    ids: ["UX-264"],
    title:
      "The Go to keyboard flag and the silent flag each have their own ground, border and text",
    async run(ctx) {
      const base = ctx.example("afternoon");
      const body = edit(base, "search-index T03", (m) => {
        m.stale = true;
        m.updated_at = Number(base.now) - SILENT_SECONDS;
      });
      const display = await showProject(ctx, body, "search-index T03");
      assert.deepEqual(await tintOf(display.locator(".flag.me")), TINTS.ask.map(rgb), "The ask.");
      assert.deepEqual(await tintOf(display.locator(".flag.st")), TINTS.silent.map(rgb), "Silent.");
    },
  },
  {
    ids: ["UX-265"],
    title:
      "A red display's RTR, call, chart line, Work bar and Needs Terry lane are the light red, not the card's red",
    async run(ctx) {
      const display = await showProject(ctx, ctx.example("afternoon"), "search-index T03");
      const lane = display.locator(".lanes li", { hasText: "Needs Terry" });
      const seen = {
        rtr: await style(display.locator(".hero .big"), "color"),
        call: await style(display.locator(".hero .lab b"), "color"),
        chart: await style(display.locator(".chart polyline"), "stroke"),
        work: await style(display.locator(".meter .bar:not(.t) i"), "backgroundColor"),
        swatch: await style(lane.locator(".lt i"), "backgroundColor"),
        lane: await style(lane.locator(".lbar i"), "backgroundColor"),
      };
      const bad = rgb(BAD);
      assert.deepEqual(seen, {
        rtr: bad,
        call: bad,
        chart: bad,
        work: bad,
        swatch: bad,
        lane: bad,
      });
    },
  },
  {
    ids: ["UX-267"],
    title:
      "The breaths are this deep: the LIVE dot from opacity 0.3 at scale 0.8 to 1 at 1.2, GO TO KEYBOARD to 18% brighter",
    async run(ctx) {
      await openWith(ctx, ctx.example("keyboard"));
      const rest = await probe<Depth>(ctx.page, depthSource(0));
      near(rest.opacity, 0.3, 0.001, "The dot's opacity as a breath starts");
      near(rest.width, DOT_PX * 0.8, 0.05, "The dot's width as a breath starts");
      near(brightness(rest.filter), 1, 0.001, "The slot's brightness as a breath starts");
      const peak = await probe<Depth>(ctx.page, depthSource(1000));
      near(peak.opacity, 1, 0.001, "The dot's opacity at the peak");
      near(peak.width, DOT_PX * 1.2, 0.05, "The dot's width at the peak");
      near(brightness(peak.filter), 1.18, 0.001, "The slot's brightness at the peak");
    },
  },
  {
    ids: ["UX-258"],
    title:
      "With nothing landing the tiles say No progress at the recent pace, and an RTR at end of block there is none of is an en dash",
    async run(ctx) {
      const body = edit(ctx.example("afternoon"), "FGA T04", (m) => {
        const metrics = m.metrics as Record<string, unknown>;
        m.color = "yellow";
        m.reason = "running_late";
        m.metrics = {
          ...metrics,
          projection_hours: null,
          chance_on_time: 0,
          call: "running_late",
          trend: {
            ...(metrics.trend as Record<string, unknown>),
            pace: 0,
            proj: null,
            finish: null,
            recent_done: 0,
          },
        };
      });
      const display = await showProject(ctx, body, "FGA T04");
      const tiles = await mapAll(display.locator(".tiles .tile"), async (tile) => [
        await plain(tile.locator("small")),
        await plain(tile.locator("b")),
        await plain(tile.locator("span")),
      ]);
      assert.deepEqual(tiles.slice(1, 3), [
        ["Lands", "No progress", "at the recent pace"],
        ["RTR at end of block", EN_DASH, "if the recent pace holds"],
      ]);
    },
  },
  {
    ids: ["UX-260"],
    title:
      "Each dot is named for a screen reader: All projects, each project's title, and Off the board for one that left",
    async run(ctx) {
      const body = board(ctx, [pick("green", "alpha"), pick("flat", "bravo")]);
      const [alpha = {}, bravo = {}] = milestones(body);
      await openWith(ctx, body);
      assert.deepEqual(await dotNames(ctx), ["All projects", titleOf(alpha), titleOf(bravo)]);
      await tapDot(ctx.page, 1);
      ctx.answer({ body: { ...body, milestones: [bravo] } });
      await pollOnce(ctx);
      assert.ok(await displayOf(ctx.page, titleOf(alpha)).isVisible(), "Alpha's display stays.");
      assert.deepEqual(await dotNames(ctx), ["All projects", "Off the board", titleOf(bravo)]);
    },
  },
  {
    ids: ["UX-260"],
    title:
      "The clock hand beside a display's RTR is named for a screen reader: Sharp up, Up, Flat, Down, Sharp down",
    async run(ctx) {
      const body = board(
        ctx,
        HANDS.map(([bin], i) => withBin(`bin-${i}`, bin)),
      );
      await openWith(ctx, body);
      const names = await mapAll(ctx.page.locator(".hero .big svg.hand"), (hand) =>
        hand.getAttribute("aria-label"),
      );
      assert.deepEqual(
        names,
        HANDS.map(([, name]) => name),
      );
    },
  },
  {
    ids: ["UX-261"],
    title:
      "The look-back and the too-early gate stay plain minutes past an hour: 75m of work, never 1h 15m",
    async run(ctx) {
      const body = edit(ctx.example("afternoon"), "FGA T04", (m) => {
        const metrics = m.metrics as Record<string, unknown>;
        metrics.trend = { ...(metrics.trend as Record<string, unknown>), minutes: 75 };
      });
      body.thresholds = {
        ...(body.thresholds as Record<string, unknown>),
        min_history_minutes: 75,
      };
      const display = await showProject(ctx, body, "FGA T04");
      const tiles = display.locator(".tiles .tile span");
      const early = displayOf(ctx.page, "auth-refresh M3").locator(".tiles .tile span");
      assert.deepEqual(
        {
          chance: await plain(tiles.nth(0)),
          trend: await plain(tiles.nth(3)),
          gate: await plain(early),
        },
        {
          chance: "3 landed in last 75m of work, 3 to go",
          trend: "over the last 75m of work",
          gate: "Needs 75m of work and 15% of the time block used.",
        },
      );
    },
  },
];

export { lookCases };
