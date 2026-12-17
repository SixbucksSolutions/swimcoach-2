// Project display checks, part 5: small blocks and the gray silent hero (MVP-11 B; ledger area L and
// the project display rows of M: UX-273, UX-140, UX-151, UX-155, UX-276). The small-blocks example
// has dotfiles M1 (green, under budget) and flickr-sync T01 (yellow, over budget).
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import type { UiCase, UiContext } from "../types.ts";
import { COLOR } from "./overview-kit.ts";
import {
  boxOf,
  displayOf,
  durText,
  edit,
  find,
  type Json,
  plain,
  showProject,
  squash,
  style,
  textOf,
  token,
} from "./project-support.ts";

/** U+00B7, the separator between the count and the hours. */
const MIDDLE_DOT = String.fromCharCode(0xb7);
const GAP_SLACK_PX = 1;
const BARE_EXTRA_PX = 10;
const SILENT_SECONDS = 1800;
const FOOTER =
  /^Last ticket move \d{1,2}:\d{2}[ap]m · reported \d{1,2}:\d{2}[ap]m by (?:claude|codex)$/u;

/** The hero's call words, which wear the display's color. */
function words(page: Page, body: Json, title: string): Locator {
  return displayOf(page, title, body).locator(".hero .lab b");
}

/** A card on the overview, found by the title it shows. */
function overviewCard(page: Page, title: string): Locator {
  return page.locator("#pages > section.page").first().locator(".pc", { hasText: title });
}

/** The color a milestone's Card is painted, as the browser writes it. */
async function cardColor(page: Page, title: string): Promise<string> {
  return await style(overviewCard(page, title), "backgroundColor");
}

/** The gap between the title and the hero below it, as the viewer sees it. */
async function gapUnderTitle(display: Locator): Promise<number> {
  const title = await boxOf(display.locator("h2"));
  return (await boxOf(display.locator(".hero"))).y - (title.y + title.height);
}

/** A silent milestone that has used no active time has no RTR: its Card and its hero are the words alone. */
async function silentAtZeroHours(ctx: UiContext): Promise<void> {
  const title = "mobile-onboarding M12";
  const body = edit(ctx.example("silent"), title, (m) => {
    m.active_hours = 0;
    m.active_minutes_since_move = 0;
    m.spark = [];
    m.metrics = {
      work: (m.metrics as Json).work,
      clock: 0,
      rtr: null,
      too_early: true,
      trend: null,
      trend_bin: null,
      projection_hours: null,
      chance_on_time: null,
      call: null,
    };
  });
  const display = await showProject(ctx, body, title);
  const quiet = (body.now as number) - (find(body, title).updated_at as number);
  const silence = `Agent silent for ${durText(quiet)}`;
  assert.equal(await plain(display.locator(".hero")), silence, "The hero is the words alone.");
  assert.equal(
    await plain(overviewCard(ctx.page, title)),
    `${title}${silence}`,
    "The Card is its title and the words alone.",
  );
}

export const smallCases: UiCase[] = [
  {
    ids: ["UX-273"],
    title: "A small block says Under budget or Over budget in its hero, and never on its Card",
    async run(ctx) {
      const body = ctx.example("small-blocks");
      await showProject(ctx, body, "dotfiles M1");
      const expected = [
        ["dotfiles M1", "Under budget", `0 of 1 done ${MIDDLE_DOT} 0.75 of 2.0 hrs`],
        ["flickr-sync T01", "Over budget", `1 of 2 done ${MIDDLE_DOT} 2.6 of 2.0 hrs`],
      ] as const;
      for (const [title, hero, blurb] of expected) {
        // biome-ignore lint/performance/noAwaitInLoops: two short reads of one page, in order
        assert.equal(await plain(words(ctx.page, body, title)), hero, title);
        assert.equal(await plain(overviewCard(ctx.page, title).locator("span")), blurb, title);
      }
    },
  },
  {
    ids: ["UX-140"],
    title:
      "A small block's display drops the RTR, the chart and the tiles, keeping work, lanes and footer",
    async run(ctx) {
      const body = ctx.example("small-blocks");
      await showProject(ctx, body, "dotfiles M1");
      await Promise.all(
        ["dotfiles M1", "flickr-sync T01"].map(async (title) => {
          const display = displayOf(ctx.page, title, body);
          assert.equal(await display.locator(".hero .big").count(), 0, `${title}: no big RTR`);
          assert.equal(
            await display.locator(".hero svg.hand").count(),
            0,
            `${title}: no clock hand`,
          );
          assert.equal(await display.locator(".chart").count(), 0, `${title}: no RTR chart`);
          assert.equal(await display.locator(".tiles").count(), 0, `${title}: no projection tiles`);
          assert.deepEqual(
            await display.locator("h4").allTextContents(),
            ["Work against time", "Swimlanes"],
            title,
          );
          assert.equal(await display.locator(".meter").count(), 1, `${title}: Work against time`);
          assert.ok((await display.locator(".lanes li").count()) > 0, `${title}: swimlanes`);
          assert.match(await textOf(display.locator(".foot")), FOOTER);
        }),
      );
      const dotfiles = displayOf(ctx.page, "dotfiles M1", body);
      assert.deepEqual(
        (await dotfiles.locator(".meter .cap").allTextContents()).map((text) => squash(text)),
        ["0 of 1 tickets · 0%", "0.75 of 2.0 hrs · 38%"],
      );
      const flickr = displayOf(ctx.page, "flickr-sync T01", body);
      assert.deepEqual(
        (await flickr.locator(".meter .cap").allTextContents()).map((text) => squash(text)),
        ["1 of 2 tickets · 50%", "2.6 of 2.0 hrs · 130%"],
      );
    },
  },
  {
    ids: ["UX-151"],
    title: "A small block is green under budget and yellow over budget",
    async run(ctx) {
      const base = ctx.example("small-blocks");
      await showProject(ctx, base, "dotfiles M1");
      assert.equal(
        await style(words(ctx.page, base, "dotfiles M1"), "color"),
        await token(ctx.page, "--ok"),
      );
      assert.equal(
        await style(words(ctx.page, base, "flickr-sync T01"), "color"),
        await token(ctx.page, "--risk"),
      );
      assert.equal(await cardColor(ctx.page, "dotfiles M1"), COLOR.okFill, "Green.");
      assert.equal(await cardColor(ctx.page, "flickr-sync T01"), COLOR.risk, "Yellow.");
    },
  },
  {
    ids: ["UX-151"],
    title:
      "A small block is red only for an ask, and gray when its agent is silent even over budget",
    async run(ctx) {
      const base = ctx.example("small-blocks");
      const body = edit(
        edit(base, "dotfiles M1", (m) => {
          m.color = "red";
          m.reason = "needs_terry";
          m.needs_me = "Review the dotfiles layout";
        }),
        "flickr-sync T01",
        (m) => {
          m.color = "gray";
          m.reason = "silent";
          m.stale = true;
          m.updated_at = (base.now as number) - SILENT_SECONDS;
        },
      );
      const red = await showProject(ctx, body, "dotfiles M1");
      assert.equal(
        await textOf(red.locator(".flag.me")),
        "Go to keyboard: Review the dotfiles layout",
      );
      assert.equal(await plain(red.locator(".hero .lab b")), "Under budget");
      assert.equal(
        await style(red.locator(".hero .lab b"), "color"),
        await token(ctx.page, "--bad"),
      );
      const gray = displayOf(ctx.page, "flickr-sync T01", body);
      assert.equal(
        await plain(gray.locator(".hero .lab b")),
        `Agent silent for ${durText(SILENT_SECONDS)}`,
      );
      assert.equal(
        await style(gray.locator(".hero .lab b"), "color"),
        await token(ctx.page, "--dim"),
      );
      assert.equal(await gray.locator(".flag.st").count(), 1);
      // On the overview: the ask goes to the GO TO KEYBOARD slot, and the silent block is a gray card.
      const slot = overviewCard(ctx.page, "GO TO KEYBOARD");
      assert.match(await textOf(slot), /dotfiles M1/u);
      assert.equal(await cardColor(ctx.page, "flickr-sync T01"), COLOR.stack1, "Gray.");
    },
  },
  {
    ids: ["UX-151"],
    title: "A finished small block is done, ranking above over budget",
    async run(ctx) {
      const base = ctx.example("small-blocks");
      // flickr-sync T01 is over budget (2.6 of 2.0 hrs); finishing both tickets makes it done.
      const body = edit(base, "flickr-sync T01", (m) => {
        m.color = "done";
        m.reason = "done";
        m.finished = 2;
        m.stalled = false;
        (m.lanes as Json).in_progress = 0;
        (m.lanes as Json).ready_for_review = 2;
      });
      const display = await showProject(ctx, body, "flickr-sync T01");
      assert.equal(await plain(display.locator(".hero .lab b")), "Done");
      assert.equal(
        await style(display.locator(".hero .lab b"), "color"),
        await token(ctx.page, "--done"),
      );
      // On the overview it is done, not over budget: it has no Card, and it is counted on the GO CODE
      // REVIEW line instead of taking a slot (UX-173).
      const cards = ctx.page.locator("#pages > section.page").first();
      assert.equal(await overviewCard(ctx.page, "flickr-sync T01").count(), 0);
      assert.equal(await overviewCard(ctx.page, "dotfiles M1").count(), 1, "The other has one.");
      assert.equal((await cards.locator(".doneline").textContent())?.trim(), "GO CODE REVIEW · 1");
    },
  },
  {
    ids: ["UX-155"],
    title: "A hero with no big RTR sits 10 px lower below the title than one with an RTR",
    async run(ctx) {
      const small = ctx.example("small-blocks");
      const ratio = ctx.example("afternoon");
      const bare = await gapUnderTitle(await showProject(ctx, small, "dotfiles M1"));
      const normal = await gapUnderTitle(await showProject(ctx, ratio, "FGA T04"));
      assert.ok(
        Math.abs(bare - normal - BARE_EXTRA_PX) <= GAP_SLACK_PX,
        `A hero with no RTR starts ${bare} px below the title, one with an RTR ${normal} px: 10 px apart.`,
      );
    },
  },
  {
    ids: ["UX-276"],
    title:
      "A silent agent's Card and display keep the RTR if there is one, draw no clock hand, and say how long it has been silent",
    async run(ctx) {
      const body = ctx.example("silent");
      const display = await showProject(ctx, body, "mobile-onboarding M12");
      const quiet =
        (body.now as number) - (find(body, "mobile-onboarding M12").updated_at as number);
      const hero = display.locator(".hero");
      assert.equal(await plain(hero.locator(".big")), "0.89");
      assert.equal(await hero.locator("svg.hand").count(), 0, "A gray card draws no arrow.");
      assert.equal(await textOf(hero.locator(".lab")), `RTR Agent silent for ${durText(quiet)}`);
      assert.equal(await style(hero.locator(".big"), "color"), await token(ctx.page, "--dim"));
      assert.equal(await style(hero.locator(".lab b"), "color"), await token(ctx.page, "--dim"));
      // Fresh agents on the same board keep their hand.
      assert.equal(await displayOf(ctx.page, "FGA T04", body).locator(".hero svg.hand").count(), 1);
      // The row is about the Card: the blurb names the reason, the RTR stays, and no hand is drawn.
      const card = overviewCard(ctx.page, "mobile-onboarding M12");
      assert.match(await textOf(card), new RegExp(`Agent silent for ${durText(quiet)}`, "u"));
      assert.match(await plain(card), /0\.89/u);
      assert.equal(await card.locator("svg").count(), 0, "The gray card draws no arrow.");
      const fresh = overviewCard(ctx.page, "FGA T04");
      assert.equal(await fresh.locator("svg").count(), 1, "A fresh card keeps its hand.");
      await silentAtZeroHours(ctx);
    },
  },
];
