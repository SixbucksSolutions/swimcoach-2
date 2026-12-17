// The screen states of the reference renders (reference.ts): each one's file name, what it shows, and how
// to bring the page there. The page is found by the names and helpers the suite's cases already use.
import assert from "node:assert/strict";
import type { Locator } from "playwright";
import { AUDIO_SPY } from "../cases/overview-alerts.ts";
import { openWith, pollOnce, settle } from "../cases/overview-kit.ts";
import { untilLabel } from "../cases/overview-nav.ts";
import { healthOf } from "../cases/overview-probe.ts";
import { until } from "../cases/project-support.ts";
import type { UiContext } from "../types.ts";
import { boardOf, type Json, type Role, titleOf, unheard } from "./data.ts";

/** The two screens Terry uses (AGENTS.md), by the harness's own device names. */
type Screen = "phone" | "ipad";

interface State {
  readonly name: string;
  readonly show: (ctx: UiContext, screen: Screen) => Promise<void>;
  /** Where the breaths are held, in ms into their 2 s cycle; 0, at rest, when left out. */
  readonly breathAt?: number;
  /** Also render the display scrolled to its end, as `<name>-bottom`, when it is taller than the screen. */
  readonly bottom?: boolean;
}

const SILENT_MINUTES = 35;
const OUTAGE_MS = 5 * 60_000;
const PEAK_MS = 1000;

/** Page source: the display that fills the screen. */
const IN_VIEW =
  // biome-ignore lint/security/noSecrets: page source, not a secret.
  '[...document.querySelectorAll("#pages > section.page")].find((s) => Math.abs(s.getBoundingClientRect().left) < 2)';

/** The roles in the grid: as many as fit in full slots, and as fit in half slots (UX-141, UX-219). */
const FULL: Readonly<Record<Screen, readonly Role[]>> = {
  phone: ["early", "tossUp", "green"],
  ipad: ["early", "tossUp", "green", "flat"],
};
const HALF: Readonly<Record<Screen, readonly Role[]>> = {
  phone: ["early", "tossUp", "green", "late", "flat", "silent"],
  ipad: ["early", "tossUp", "green", "late", "flat", "silent", "up", "smallOver", "stalled"],
};

/** GO TO KEYBOARD, in the room the last of these roles leaves. */
function withKeyboard(roles: readonly Role[]): Role[] {
  return ["red", ...roles.slice(0, -1)];
}

/** The busiest overview that still fits: every color, GO TO KEYBOARD and the GO CODE REVIEW line. */
function busiest(ctx: UiContext, screen: Screen): Json {
  return boardOf(ctx, [...withKeyboard(HALF[screen]), "done"]);
}

/** The overview with these roles. */
function overview(roles: (screen: Screen) => readonly Role[]): State["show"] {
  return (ctx, screen) => openWith(ctx, boardOf(ctx, roles(screen)));
}

/**
 * Clicks a part of the page. Not a tap: Playwright aims one by the page's own pixels, and on the iPad,
 * whose page is scaled by 1.09 (UX-220), it lands beside what it aims at.
 */
async function click(part: Locator): Promise<void> {
  await part.dispatchEvent("click");
}

/** Brings a project's display to rest on the screen, by its dot. */
async function toDisplay(ctx: UiContext, body: Json, role: Role): Promise<void> {
  await openWith(ctx, body);
  const titles = (body.milestones as Json[]).map((m) => `${m.project} ${m.milestone}`);
  const index = titles.indexOf(titleOf(role)) + 1;
  assert.ok(index > 0, `The board has no ${role}.`);
  await click(ctx.page.locator("#dots button").nth(index));
  await until(
    ctx.page,
    `display ${index}`,
    async () =>
      await ctx.page.evaluate<boolean>(
        `(() => { const p = document.querySelector("#pages"); return p.scrollLeft === ${index} * p.clientWidth; })()`,
      ),
  );
}

/** One project's display, on the board with one of each color. */
function project(name: string, role: Role): State {
  return {
    name,
    bottom: true,
    show: (ctx, screen) =>
      toDisplay(
        ctx,
        boardOf(ctx, [
          ...new Set<Role>([...withKeyboard(HALF[screen]), "silent", "done", "small", role]),
        ]),
        role,
      ),
  };
}

async function offline(ctx: UiContext, screen: Screen): Promise<void> {
  await openWith(ctx, busiest(ctx, screen));
  ctx.answer({ fail: "abort" });
  await ctx.page.clock.fastForward(OUTAGE_MS);
  await ctx.advance(1000);
  await settle(ctx);
  assert.equal((await healthOf(ctx.page)).label, "OFFLINE");
}

/** The page's one reload for sign-in (UX-154) comes first; the board answers it, then refuses again. */
async function signIn(ctx: UiContext, screen: Screen): Promise<void> {
  const body = busiest(ctx, screen);
  let loads = 0;
  ctx.page.on("request", (r) => {
    if (r.isNavigationRequest()) {
      loads += 1;
      if (loads === 2) {
        ctx.answer({ body });
      }
    }
  });
  ctx.answer({ fail: 401 });
  await ctx.open();
  assert.ok(await untilLabel(ctx, "LIVE"), "The reloaded page reads LIVE.");
  await settle(ctx);
  ctx.answer({ fail: 401 });
  await pollOnce(ctx);
  assert.equal((await healthOf(ctx.page)).label, "SIGN IN");
}

/** No poll has been answered yet: the box waits, and there are no cards. */
async function waiting(ctx: UiContext): Promise<void> {
  ctx.answer({ fail: "abort" });
  await ctx.open();
  await settle(ctx);
}

/** The bell after `taps` taps on it: the first brings sound to life, the second turns Alerts off. */
function bell(taps: number): State["show"] {
  return async (ctx, screen) => {
    await ctx.page.addInitScript(AUDIO_SPY);
    await openWith(ctx, boardOf(ctx, FULL[screen]));
    for (let tap = 0; tap < taps; tap += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each tap acts on what the one before it left
      await click(ctx.page.locator("#snd"));
    }
    await settle(ctx);
  };
}

async function scrolled(ctx: UiContext, screen: Screen): Promise<void> {
  const more: Role[] = ["up", "stalled", "smallOver", "small"];
  await openWith(ctx, boardOf(ctx, [...new Set<Role>([...HALF[screen], ...more, "red", "done"])]));
  await toEnd(ctx);
}

/** Scrolls the display on screen to its end; false when it all fits already. */
async function toEnd(ctx: UiContext): Promise<boolean> {
  return await ctx.page.evaluate<boolean>(
    `(() => { const s = ${IN_VIEW}; s.scrollTop = s.scrollHeight; return s.scrollTop > 0; })()`,
  );
}

/** The project leaves the board while its display is on screen (UX-187): its notice counts from 5. */
async function departed(ctx: UiContext): Promise<void> {
  await toDisplay(ctx, boardOf(ctx, ["tossUp", "green", "flat"]), "green");
  ctx.answer({ body: boardOf(ctx, ["tossUp", "flat"]) });
  await pollOnce(ctx);
  const note = (await ctx.page.locator(".gone-note").textContent()) ?? "";
  assert.ok(note.endsWith("in 5 s"), `The notice is fresh: "${note}".`);
}

const STATES: readonly State[] = [
  { name: "overview-full-slots", show: overview((screen) => FULL[screen]) },
  {
    name: "overview-full-slots-keyboard",
    show: overview((screen) => withKeyboard(FULL[screen])),
  },
  { name: "overview-half-slots", show: overview((screen) => HALF[screen]) },
  {
    name: "overview-half-slots-keyboard-review",
    show: async (ctx, screen) => openWith(ctx, busiest(ctx, screen)),
  },
  {
    name: "overview-breath-peak",
    breathAt: PEAK_MS,
    show: async (ctx, screen) => openWith(ctx, busiest(ctx, screen)),
  },
  { name: "overview-scrolled", show: scrolled },
  { name: "overview-small-blocks", show: overview(() => ["small", "smallOver"]) },
  { name: "overview-all-done", show: overview(() => ["done", "doneToo"]) },
  {
    name: "overview-empty",
    show: async (ctx) => openWith(ctx, ctx.example("empty")),
  },
  { name: "overview-waiting", show: waiting },
  {
    name: "overview-stale",
    show: async (ctx, screen) => openWith(ctx, unheard(busiest(ctx, screen), SILENT_MINUTES)),
  },
  { name: "overview-offline", show: offline },
  { name: "overview-sign-in", show: signIn },
  { name: "overview-bell-on", show: bell(1) },
  { name: "overview-bell-off", show: bell(2) },
  project("project-green", "green"),
  project("project-yellow", "tossUp"),
  project("project-red", "red"),
  project("project-gray-silent", "silent"),
  project("project-gray-too-early", "early"),
  project("project-done", "done"),
  project("project-small-block", "small"),
  { name: "project-departed", show: departed },
];

export type { Screen, State };
export { STATES, toEnd };
