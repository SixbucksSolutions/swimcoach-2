// The UI suite's harness (MVP-11; docs/planning/t5-interfaces.md). Black box: it loads the page from
// a deployment over HTTP and answers the page's own state polls through Playwright's request routing,
// so the suite never writes to the server and is safe against production. Every body it hands the
// page MUST match contract/schemas/state.schema.json, which is the contract the API suite proves the
// server keeps. It imports nothing from the MVP.
import { readFileSync } from "node:fs";
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  chromium,
  type LaunchOptions,
  type Page,
  type Route,
  webkit,
} from "playwright";
import { expectSchema } from "../api/schema.ts";
import { STATE_PATH } from "../api/transport.ts";
import type { Answer, Device, UiContext } from "./types.ts";

const EXAMPLES = new URL("../../contract/schemas/examples/", import.meta.url);
/** Each device's browser context (types.ts, Device). The screen is the viewport unless it says. */
const DEVICES = {
  phone: { viewport: { width: 402, height: 874 }, scale: 3, mobile: true },
  ipad: { viewport: { width: 820, height: 1180 }, scale: 2, mobile: true },
  "ipad-app": { viewport: { width: 820, height: 1136 }, scale: 2, mobile: true },
  "ipad-landscape": { viewport: { width: 1180, height: 820 }, scale: 2, mobile: true },
  laptop: { viewport: { width: 1280, height: 800 }, scale: 2, mobile: false },
} as const satisfies Record<
  Device,
  { viewport: { width: number; height: number }; scale: number; mobile: boolean }
>;
const REVEAL_STEP_MS = 100;
const REVEAL_STEPS = 60;
const PAUSE_AHEAD_MS = 1000;
const MS_PER_SECOND = 1000;
const HTTP_OK = 200;
const HTTP_FOUND = 302;

type BrowserName = "webkit" | "chrome";

interface Target {
  /** The page's origin, such as https://swimcoach-test.example.workers.dev. */
  readonly url: string;
  /** The Access service-token headers, or none for a local server. */
  readonly headers: Readonly<Record<string, string>>;
}

/** A case's context plus what run.ts needs after the case: closing it, and any route failure. */
type CaseContext = UiContext & {
  /** Errors the page's state route met while answering (a refused fulfill, for one). */
  failures: () => readonly unknown[];
  close: () => Promise<void>;
};

/** A fixed time and place for a page, so that two runs draw the same times (reference.ts). */
interface Moment {
  /** When the page opens, in epoch milliseconds. */
  readonly startMs: number;
  /** An IANA time zone, such as "America/New_York". */
  readonly timeZone: string;
}

interface UiRun {
  /** A fresh context; the machine's own time and time zone unless a moment is given. */
  newContext: (device?: Device, moment?: Moment) => Promise<CaseContext>;
  /** The browser's version, such as "27.0". */
  version: () => string;
  close: () => Promise<void>;
}

type Json = Record<string, unknown>;

/** One case's mutable state: what the next poll gets, page time moved so far, route failures. */
interface CaseState {
  answer: Answer;
  advancedMs: number;
  readonly startMs: number;
  readonly failures: unknown[];
}

/** A contract example with every time moved by the same amount, so its `now` is `nowSeconds`. */
function shifted(body: Json, nowSeconds: number): Json {
  const out = structuredClone(body);
  const shift = nowSeconds - Number(body.now);
  out.now = nowSeconds;
  if (typeof out.last_report_at === "number") {
    out.last_report_at += shift;
  }
  for (const m of out.milestones as Json[]) {
    for (const key of ["first_report_at", "updated_at", "last_move_at"]) {
      m[key] = Number(m[key]) + shift;
    }
    m.spark = (m.spark as [number, number][]).map(([t, v]) => [Math.round(t + shift), v]);
  }
  return out;
}

function exampleBody(name: string): Json {
  return JSON.parse(readFileSync(new URL(`state.${name}.json`, EXAMPLES), "utf8")) as Json;
}

async function launch(name: BrowserName, options: LaunchOptions = {}): Promise<Browser> {
  if (name === "chrome") {
    return await chromium.launch({ ...options, channel: "chrome" });
  }
  return await webkit.launch(options);
}

async function contextFor(
  browser: Browser,
  target: Target,
  device: Device,
  timeZone?: string,
): Promise<BrowserContext> {
  const { viewport, scale, mobile } = DEVICES[device];
  const zone: BrowserContextOptions = {};
  if (timeZone !== undefined) {
    zone.timezoneId = timeZone;
  }
  return await browser.newContext({
    ...zone,
    viewport,
    deviceScaleFactor: scale,
    isMobile: mobile,
    hasTouch: mobile,
    // biome-ignore lint/style/useNamingConvention: Playwright's own option name.
    extraHTTPHeaders: { ...target.headers },
  });
}

/** Gives one intercepted state poll the case's current answer. */
async function giveAnswer(route: Route, answer: Answer): Promise<void> {
  if ("body" in answer) {
    await route.fulfill({
      status: HTTP_OK,
      contentType: "application/json",
      headers: { "Cache-Control": "no-store" },
      body: JSON.stringify(answer.body),
    });
  } else if (answer.fail === "abort") {
    await route.abort("failed");
  } else if (answer.fail === "redirect") {
    await route.fulfill({
      status: HTTP_FOUND,
      // biome-ignore lint/style/useNamingConvention: an HTTP header name.
      headers: { Location: "/cdn-cgi/access/login" },
    });
  } else {
    await route.fulfill({ status: answer.fail, contentType: "application/json", body: "{}" });
  }
}

/** Answers the page's own state poll, and only it: the exact URL on the target's origin. */
async function routeStatePolls(page: Page, target: Target, state: CaseState): Promise<void> {
  const { origin } = new URL(target.url);
  await page.route(`${origin}${STATE_PATH}`, async (route) => {
    try {
      await giveAnswer(route, state.answer);
    } catch (error) {
      // A refused answer MUST fail the case, never vanish as an unhandled rejection.
      state.failures.push(error);
    }
  });
}

/** Loads "/" and moves the paused page clock on until the page has revealed itself. */
async function openPage(page: Page, target: Target, state: CaseState): Promise<void> {
  await page.goto(`${target.url}/`);
  for (let step = 0; step < REVEAL_STEPS; step += 1) {
    // The page drops the `loading` class from <html> once it has revealed itself.
    // biome-ignore lint/performance/noAwaitInLoops: each step looks, then moves the page clock on; the steps are ordered in time
    if ((await page.locator("html.loading").count()) === 0) {
      return;
    }
    await page.clock.runFor(REVEAL_STEP_MS);
    state.advancedMs += REVEAL_STEP_MS;
  }
  throw new Error("The page did not reveal itself within 6 s of page time.");
}

/** Checks an answer before any poll gets it. */
function checkAnswer(next: Answer, browserName: BrowserName): void {
  if ("body" in next) {
    expectSchema("state.schema.json", next.body);
  } else if (next.fail === "redirect" && browserName === "webkit") {
    throw new Error(
      "WebKit refuses a scripted redirect; run this case with --browser chrome (401 and 403 are the WebKit sign-in answers).",
    );
  }
}

/** One case's context, in a fresh browser context: a paused clock, and the state route. */
async function newCaseContext(
  context: BrowserContext,
  target: Target,
  browserName: BrowserName,
  startMs: number,
): Promise<CaseContext> {
  const page = await context.newPage();
  const state: CaseState = {
    answer: { fail: "abort" },
    advancedMs: 0,
    startMs,
    failures: [],
  };
  // Paused, so page time moves only through open() and advance(), and now() always matches it. The
  // pause point is one second past the install time: real time keeps running between the two calls,
  // and pausing at the install time itself can land "in the past" (MVP-11 A review, 2026-11-14).
  await page.clock.install({ time: state.startMs });
  await page.clock.pauseAt(state.startMs + PAUSE_AHEAD_MS);
  state.advancedMs = PAUSE_AHEAD_MS;
  await routeStatePolls(page, target, state);
  return {
    page,
    answer(next) {
      checkAnswer(next, browserName);
      state.answer = next;
    },
    open: () => openPage(page, target, state),
    async advance(ms) {
      await page.clock.runFor(ms);
      state.advancedMs += ms;
    },
    example(name) {
      return shifted(exampleBody(name), (state.startMs + state.advancedMs) / MS_PER_SECOND);
    },
    now() {
      return (state.startMs + state.advancedMs) / MS_PER_SECOND;
    },
    failures: () => state.failures,
    close: () => context.close(),
  };
}

/** Starts one browser for a run; each case gets its own context, page and clock. */
async function startUi(target: Target, browserName: BrowserName): Promise<UiRun> {
  const browser = await launch(browserName);
  return {
    async newContext(device, moment) {
      const context = await contextFor(browser, target, device ?? "phone", moment?.timeZone);
      return await newCaseContext(context, target, browserName, moment?.startMs ?? Date.now());
    },
    version: () => browser.version(),
    close: () => browser.close(),
  };
}

export type { BrowserName, CaseContext, Moment, Target, UiRun };
export { contextFor, launch, shifted, startUi };
