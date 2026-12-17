// Project display checks, part 2: the sections between the hero and the swimlanes (MVP-11 B; ledger
// area G, UX-085 to UX-091): the Projection tiles, Work against time, the footer. The RTR chart above
// them is project-timeline.ts.
import assert from "node:assert/strict";
import type { Locator } from "playwright";
import type { UiCase } from "../types.ts";
import {
  boxOf,
  clockText,
  displayOf,
  edit,
  find,
  plain,
  showProject,
  squash,
  style,
  textOf,
  token,
} from "./project-support.ts";

const BAR_SLACK = 0.015;

/** What one Projection tile shows: its label, its big value and its caption. */
async function tileOf(tile: Locator): Promise<[string, string, string]> {
  return [
    await plain(tile.locator("small")),
    await plain(tile.locator("b")),
    await plain(tile.locator("span")),
  ];
}

/** The fill of the tickets bar and of the hours bar in Work against time. */
function workBar(display: Locator): Locator {
  return display.locator(".meter .bar:not(.t) i");
}

function timeBar(display: Locator): Locator {
  return display.locator(".meter .bar.t i");
}

/** How full a bar is, 0 to 1, from the boxes the viewer sees. */
async function fill(bar: Locator): Promise<number> {
  return (await boxOf(bar.locator("i"))).width / (await boxOf(bar)).width;
}

/** The text of the last few caption lines: every caption on the page whose last line is one word. */
const STRANDED_SCRIPT = `(() => {
  const found = [];
  for (const span of document.querySelectorAll("#pages .tile span")) {
    const node = span.firstChild;
    const words = (node?.textContent ?? "").split(" ");
    if (node === null || words.length < 2) continue;
    const tops = [];
    let at = 0;
    for (const word of words) {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + word.length);
      tops.push(Math.round(range.getBoundingClientRect().top));
      at += word.length + 1;
    }
    const last = Math.max(...tops);
    if (tops.filter((top) => top === last).length === 1 && new Set(tops).size > 1) found.push(node.textContent);
  }
  return found;
})()`;

export const sectionCases: UiCase[] = [
  {
    ids: ["UX-226"],
    title:
      "A projection tile gives the chance on time, with how many landed lately and how many are to go",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const display = await showProject(ctx, body, "FGA T04");
      assert.equal(await display.locator("h4", { hasText: "Projection" }).count(), 1);
      assert.deepEqual(await tileOf(display.locator(".tiles .tile").nth(0)), [
        "Chance on time",
        "88%",
        "3 landed in last 60m of work, 3 to go",
      ]);
      const falling = displayOf(ctx.page, "docs-site T02", body);
      assert.deepEqual(await tileOf(falling.locator(".tiles .tile").nth(0)), [
        "Chance on time",
        "38%",
        "1 landed in last 60m of work, 2 to go",
      ]);
    },
  },
  {
    ids: ["UX-086"],
    title: "A projection tile says where the block lands: how early or how late",
    async run(ctx) {
      const base = ctx.example("afternoon");
      const display = await showProject(ctx, base, "FGA T04");
      assert.deepEqual(await tileOf(display.locator(".tiles .tile").nth(1)), [
        "Lands",
        "1h 10m early",
        "projected landing",
      ]);
      const late = displayOf(ctx.page, "docs-site T02", base);
      assert.deepEqual(await tileOf(late.locator(".tiles .tile").nth(1)), [
        "Lands",
        "1h 00m late",
        "projected landing",
      ]);
    },
  },
  {
    ids: ["UX-227"],
    title:
      "Projection tiles give the RTR at the end of the block and the RTR trend as a signed change",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const display = await showProject(ctx, body, "FGA T04");
      assert.deepEqual(await tileOf(display.locator(".tiles .tile").nth(2)), [
        "RTR at end of block",
        "1.50",
        "if the recent pace holds",
      ]);
      assert.deepEqual(await tileOf(display.locator(".tiles .tile").nth(3)), [
        "RTR trend",
        "+0.56",
        "over the last 60m of work",
      ]);
      const falling = displayOf(ctx.page, "docs-site T02", body);
      assert.deepEqual(await tileOf(falling.locator(".tiles .tile").nth(2)), [
        "RTR at end of block",
        "0.83",
        "if the recent pace holds",
      ]);
      assert.deepEqual(await tileOf(falling.locator(".tiles .tile").nth(3)), [
        "RTR trend",
        "−0.50",
        "over the last 60m of work",
      ]);
    },
  },
  {
    ids: ["UX-228"],
    title: "Too early to call: one tile says so and states the gates",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const display = await showProject(ctx, body, "auth-refresh M3");
      const tiles = display.locator(".tiles .tile");
      assert.equal(await tiles.count(), 1);
      assert.deepEqual(await tileOf(tiles), [
        "The call",
        "Too early to call",
        "Needs 45m of work and 15% of the time block used.",
      ]);
    },
  },
  {
    ids: ["UX-229"],
    title: "Work against time has two bars: tickets done of total, and hours used of allocated",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const display = await showProject(ctx, body, "FGA T04");
      assert.equal(await display.locator("h4", { hasText: "Work against time" }).count(), 1);
      assert.deepEqual(await display.locator(".meter label").allTextContents(), ["Work", "Time"]);
      assert.deepEqual(
        (await display.locator(".meter .cap").allTextContents()).map((text) =>
          text.replaceAll(/\s+/gu, " "),
        ),
        ["4 of 7 tickets · 57%", "1.83 of 4.0 hrs · 46%"],
      );
      const bars = display.locator(".meter .bar");
      assert.ok(
        Math.abs((await fill(bars.nth(0))) - 4 / 7) < BAR_SLACK,
        "The tickets bar is 4 of 7 full.",
      );
      assert.ok(
        Math.abs((await fill(bars.nth(1))) - 1.83 / 4) < BAR_SLACK,
        "The hours bar is 1.83 of 4 full.",
      );
      const yellow = displayOf(ctx.page, "docs-site T02", body);
      assert.deepEqual(
        (await yellow.locator(".meter .cap").allTextContents()).map((text) =>
          text.replaceAll(/\s+/gu, " "),
        ),
        ["4 of 6 tickets · 67%", "2 of 3.0 hrs · 67%"],
      );
    },
  },
  {
    ids: ["UX-229", "UX-231"],
    title:
      "While a ticket waits on Terry the Work bar counts it and RTR does not, and no words explain it",
    async run(ctx) {
      // 4 of 6 tickets finished and one waiting, at 1.5 of 2.5 hours: 4/5 over 60% is 1.33, and 4/6
      // would be 1.11.
      const display = await showProject(ctx, ctx.example("keyboard"), "localswim V2 T06");
      assert.equal(await textOf(display.locator(".hero")), "1.3 3 RTR · sharp up On time");
      const captions = await display.locator(".meter .cap").allTextContents();
      assert.deepEqual(captions.map(squash), ["4 of 6 tickets · 67%", "1.5 of 2.5 hrs · 60%"]);
      assert.ok(
        Math.abs((await fill(display.locator(".meter .bar").nth(0))) - 4 / 6) < BAR_SLACK,
        "The tickets bar is 4 of 6 full.",
      );
      assert.equal(
        (await tileOf(display.locator(".tiles .tile").nth(0)))[2],
        "3 landed in last 60m of work, 1 to go",
        "The waiting ticket is not one that is to go.",
      );
    },
  },
  {
    ids: ["UX-231"],
    title: "With every ticket waiting on Terry the display shows no RTR and the Work bar stays",
    async run(ctx) {
      const title = "localswim V2 T06";
      const body = edit(ctx.example("keyboard"), title, (m) => {
        m.lanes = {
          ready_for_work: 0,
          in_progress: 0,
          needs_terry: 6,
          ready_for_review: 0,
          completed: 0,
        };
        m.finished = 0;
        m.metrics = { ...(m.metrics as Record<string, unknown>), work: null, rtr: null };
      });
      const display = await showProject(ctx, body, title);
      assert.equal(await display.locator(".hero .big").count(), 0, "There is no RTR to show.");
      const captions = await display.locator(".meter .cap").allTextContents();
      assert.equal(squash(captions[0]), "0 of 6 tickets · 0%");
      assert.equal(
        await ctx.page.locator("#pages .cards .pc b").first().textContent(),
        "GO TO KEYBOARD",
      );
    },
  },
  {
    ids: ["UX-167"],
    title: "The Work bar takes the display's color on every level; the Time bar stays neutral",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const green = await showProject(ctx, body, "FGA T04");
      const levels = [
        [green, "--ok"],
        [displayOf(ctx.page, "docs-site T02", body), "--risk"],
        [displayOf(ctx.page, "search-index T03", body), "--bad"],
        [displayOf(ctx.page, "auth-refresh M3", body), "--dim"],
        [displayOf(ctx.page, "localswim V2 T06", body), "--done"],
      ] as const;
      const dim = await token(ctx.page, "--dim");
      const seen = await Promise.all(
        levels.map(async ([display, tone]) => ({
          tone,
          work: await style(workBar(display), "backgroundColor"),
          want: await token(ctx.page, tone),
          time: await style(timeBar(display), "backgroundColor"),
        })),
      );
      for (const { tone, work, want, time } of seen) {
        assert.equal(work, want, `${tone}: Work bar`);
        // The Time bar is the same neutral on every level.
        assert.equal(time, dim, `${tone}: Time bar`);
      }
    },
  },
  {
    ids: ["UX-091"],
    title: "The footer gives the last ticket move, the last report time and the reporting agent",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const display = await showProject(ctx, body, "FGA T04");
      const fga = find(body, "FGA T04");
      assert.equal(
        await textOf(display.locator(".foot")),
        `Last ticket move ${clockText(fga.last_move_at as number)} · reported ${clockText(fga.updated_at as number)} by claude`,
      );
      const codex = find(body, "auth-refresh M3");
      assert.equal(
        await textOf(displayOf(ctx.page, "auth-refresh M3", body).locator(".foot")),
        `Last ticket move ${clockText(codex.last_move_at as number)} · reported ${clockText(codex.updated_at as number)} by codex`,
      );
    },
  },
  {
    ids: ["UX-102"],
    title: "A tile caption never strands a single word on its last line",
    async run(ctx) {
      const body = ctx.example("afternoon");
      await showProject(ctx, body, "FGA T04");
      assert.deepEqual(await ctx.page.evaluate(STRANDED_SCRIPT), []);
    },
  },
];
