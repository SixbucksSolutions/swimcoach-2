// Project display checks, the numbers the display bends (localswim #0095; UX-240 to UX-243): the chance
// on time's limits, and the RTR chart's scale, its cap at 3 and its end label. Positions are read from
// what is drawn: the line's points in percent of the plot, and the labels' boxes.
import assert from "node:assert/strict";
import type { Locator } from "playwright";
import type { UiCase, UiContext } from "../types.ts";
import { near } from "./overview-kit.ts";
import { boxOf, edit, plain, showProject, style, token } from "./project-support.ts";

const PROJECT = "FGA T04";
const HOUR = 3600;
const PERCENT = 100;
/** How far the plot's scale reaches past the values at each end, as a share of their range. */
const PAD = 0.06;
/** The scale always covers at least these. */
const SCALE_LOW = 0.5;
const SCALE_HIGH = 1.5;
const CAP = 3;
/** Half a pixel of the plot's 150, in percent, and a little for rounding. */
const PERCENT_SLACK = 0.5;
const PIXEL_SLACK = 1;

type Sample = readonly [hoursAgo: number, rtr: number];

/** One label right of the plot: its words, and its middle in percent of the plot's height. */
interface Label {
  readonly text: string;
  readonly at: number;
  readonly loc: Locator;
}

/** Opens the project's display with these RTR samples. */
async function chartOf(ctx: UiContext, samples: readonly Sample[]): Promise<Locator> {
  const now = Math.floor(ctx.now());
  const body = edit(ctx.example("afternoon"), PROJECT, (m) => {
    m.spark = samples.map(([ago, rtr]) => [now - ago * HOUR, rtr]);
  });
  return await showProject(ctx, body, PROJECT);
}

/** The line's points: how far right and how far down, each in percent of the plot. */
async function pointsOf(display: Locator): Promise<[number, number][]> {
  const line = display.locator(".chart polyline");
  const raw = (await line.getAttribute("points")) ?? "";
  return raw
    .trim()
    .split(/\s+/u)
    .map((pair) => pair.split(",").map(Number) as [number, number]);
}

async function labelsOf(display: Locator): Promise<Label[]> {
  const plot = await boxOf(display.locator(".chart"));
  const spans = await display.locator(".chart span").all();
  return await Promise.all(
    spans.map(async (loc) => {
      const box = await boxOf(loc);
      assert.ok(box.x >= plot.x + plot.width, "The label is right of the plot.");
      const at = ((box.y + box.height / 2 - plot.y) / plot.height) * PERCENT;
      return { text: await plain(loc), at, loc };
    }),
  );
}

/** Where a value sits on a scale from `low` to `high` with its padding, in percent from the top. */
function heightOf(value: number, low: number, high: number): number {
  const pad = (high - low) * PAD;
  return (1 - (value - low + pad) / (high - low + 2 * pad)) * PERCENT;
}

/** Asserts where the line's points are, and where the dashed 1.00 line and its label are. */
async function drawnOn(
  display: Locator,
  samples: readonly Sample[],
  low: number,
  high: number,
): Promise<void> {
  const points = await pointsOf(display);
  assert.equal(points.length, samples.length, "One point per sample.");
  const [first = [0, 0], last = [0, 0]] = [samples[0], samples.at(-1)];
  samples.forEach(([ago, rtr], i) => {
    const [x, y] = points[i] ?? [Number.NaN, Number.NaN];
    const right = ((first[0] - ago) / (first[0] - last[0])) * PERCENT;
    near(x, right, PERCENT_SLACK, `Sample ${i + 1} is placed by its time`);
    near(y, heightOf(Math.min(rtr, CAP), low, high), PERCENT_SLACK, `Sample ${i + 1} by its RTR`);
  });
  const dashed = Number(await display.locator(".chart line").getAttribute("y1"));
  near(dashed, heightOf(1, low, high), PERCENT_SLACK, "The dashed line is at 1.00");
  const one = (await labelsOf(display)).find((l) => l.text === "1.00");
  near(one?.at ?? Number.NaN, dashed, PIXEL_SLACK, "Its label sits at the line");
}

function tilePercent(display: Locator): Promise<string> {
  return plain(display.locator(".tiles .tile").nth(0).locator("b"));
}

/** Opens a board and shows the project's display with this chance on time. */
async function chanceShown(ctx: UiContext, chance: number): Promise<string> {
  const body = edit(ctx.example("afternoon"), PROJECT, (m) => {
    (m.metrics as Record<string, unknown>).chance_on_time = chance;
  });
  return await tilePercent(await showProject(ctx, body, PROJECT));
}

export const chartCases: UiCase[] = [
  {
    ids: ["UX-240"],
    title: "Chance on time never reads 100% or 0%: a sure thing is 99% and a lost cause 1%",
    async run(ctx) {
      assert.equal(await chanceShown(ctx, 1), "99%");
      assert.equal(await chanceShown(ctx, 0.994), "99%");
      assert.equal(await chanceShown(ctx, 0.985), "99%", "A value inside the limits is rounded.");
      assert.equal(await chanceShown(ctx, 0.0004), "1%");
      assert.equal(await chanceShown(ctx, 0), "1%");
    },
  },
  {
    ids: ["UX-241"],
    title:
      "The RTR chart's scale covers at least 0.5 to 1.5, so a steady project draws a nearly flat line, and its points are placed by wall-clock time",
    async run(ctx) {
      // Three hours with a two-hour pause: the pause takes two thirds of the width.
      const steady: Sample[] = [
        [3, 1],
        [2.5, 1.05],
        [0.5, 1],
        [0, 1.08],
      ];
      const display = await chartOf(ctx, steady);
      await drawnOn(display, steady, SCALE_LOW, SCALE_HIGH);
      const heights = (await pointsOf(display)).map(([, y]) => y);
      const spread = Math.max(...heights) - Math.min(...heights);
      assert.ok(spread < 10, `0.08 of RTR is under a tenth of the plot (${spread}%).`);
      const wide: Sample[] = [
        [2, 0.2],
        [1, 2.4],
        [0, 1.6],
      ];
      await drawnOn(await chartOf(ctx, wide), wide, 0.2, 2.4);
    },
  },
  {
    ids: ["UX-241"],
    title:
      "The RTR chart's line is 3 px in the state color, its 1.00 line is dashed 4 and 4, and its plot is 150 px tall with a left and a bottom edge",
    async run(ctx) {
      const display = await showProject(ctx, ctx.example("afternoon"), PROJECT);
      const line = display.locator(".chart polyline");
      assert.equal(Number.parseFloat(await style(line, "strokeWidth")), 3);
      assert.equal(await style(line, "strokeLinejoin"), "round");
      assert.equal(await style(line, "strokeLinecap"), "round");
      assert.equal(await style(line, "stroke"), await token(ctx.page, "--ok"));
      const one = display.locator(".chart line");
      const dashes = (await style(one, "strokeDasharray")).match(/[\d.]+/gu)?.map(Number);
      assert.deepEqual(dashes, [4, 4]);
      assert.equal(await style(one, "stroke"), await token(ctx.page, "--dim"));
      const plot = display.locator(".chart");
      const edges = ["Top", "Right", "Bottom", "Left"].map((e) => style(plot, `border${e}Width`));
      assert.deepEqual(await Promise.all(edges), ["0px", "0px", "1px", "1px"]);
      assert.equal(await style(plot, "borderLeftColor"), await token(ctx.page, "--line"));
      assert.equal(await style(plot, "height"), "150px");
      assert.equal(await style(plot, "marginRight"), "38px", "The labels have 38 px.");
      const label = display.locator(".chart span").first();
      assert.equal(await style(label, "fontSize"), "11px");
    },
  },
  {
    ids: ["UX-242"],
    title: "An RTR over 3 is drawn at 3, and the label at the line's end then reads 3.00",
    async run(ctx) {
      const high: Sample[] = [
        [2, 0.9],
        [1, 7],
        [0, 4.2],
      ];
      const display = await chartOf(ctx, high);
      await drawnOn(display, high, SCALE_LOW, CAP);
      const labels = await labelsOf(display);
      assert.deepEqual(
        labels.map((l) => l.text).sort((a, b) => a.localeCompare(b)),
        ["1.00", "3.00"],
      );
    },
  },
  {
    ids: ["UX-242"],
    title:
      "The last RTR is written bold in the state color at the line's end, as 1.00 is in gray at its own, and is left out where it would run into 1.00",
    async run(ctx) {
      // On the 0.5 to 1.5 scale 9% of the plot is 0.1008 of RTR: 1.11 is past it and 1.09 is not.
      const display = await chartOf(ctx, [
        [1, 0.9],
        [0, 1.11],
      ]);
      const labels = await labelsOf(display);
      const one = labels.find((l) => l.text === "1.00");
      assert.ok(one, "The dashed line has its label.");
      assert.equal(await style(one.loc, "color"), await token(ctx.page, "--dim"));
      assert.equal(await style(one.loc, "fontWeight"), "700");
      const end = labels.find((l) => l.text === "1.11");
      assert.ok(end, "The last value has its label.");
      near(end.at, heightOf(1.11, SCALE_LOW, SCALE_HIGH), PIXEL_SLACK, "It sits at the line's end");
      assert.equal(await style(end.loc, "color"), await token(ctx.page, "--ok"));
      assert.equal(await style(end.loc, "fontWeight"), "700");
      const near1 = await chartOf(ctx, [
        [1, 0.9],
        [0, 1.09],
      ]);
      assert.deepEqual(
        (await labelsOf(near1)).map((l) => l.text),
        ["1.00"],
      );
    },
  },
  {
    ids: ["UX-243"],
    title: "With fewer than two samples one sentence stands in for the RTR chart",
    async run(ctx) {
      for (const samples of [[], [[0, 1.2]]] as Sample[][]) {
        // biome-ignore lint/performance/noAwaitInLoops: one page, one board after the other
        const display = await chartOf(ctx, samples);
        assert.equal(await display.locator(".chart").count(), 0, "No chart.");
        assert.equal(await display.locator(".xax").count(), 0, "And no times under it.");
        const empty = display.getByText("The RTR timeline appears after the second report.", {
          exact: true,
        });
        assert.equal(await empty.count(), 1);
        assert.ok(await empty.isVisible());
      }
    },
  },
];
