// Stand-ins for the platform, for the cases that need a browser to do what a test browser never does by
// itself (localswim #0095): a poll whose answer is held back, a page that leaves view and comes back, and
// an audio system that stops or never starts. Each replaces only what the browser gives the page, never
// the page's code.
import type { Route } from "playwright";
import { STATE_PATH } from "../../api/transport.ts";
import type { UiContext } from "../types.ts";
import { AUDIO_SPY } from "./overview-alerts.ts";
import type { Json } from "./overview-kit.ts";
import { waitFor } from "./overview-nav.ts";

const HTTP_OK = 200;

/** The state polls a case is holding open. */
interface HeldPolls {
  /** How many polls have reached the case since the hold began, the answered ones included. */
  readonly count: () => number;
  /** Waits in real time until `n` polls in all have reached the case. False if they never do. */
  readonly reached: (n: number) => Promise<boolean>;
  /** Answers the oldest poll still held, with a 200 and this body, whatever its shape. */
  readonly answer: (body: unknown) => Promise<void>;
  /** Gives later polls back to the case's own `ctx.answer`. Polls already held stay held. */
  readonly end: () => Promise<void>;
}

/**
 * Holds every state poll from now on: the page has asked and no answer comes until the case gives one.
 * The route is the case's own, in front of the harness's, so the frozen Answer format stays as it is.
 */
async function holdPolls(ctx: UiContext): Promise<HeldPolls> {
  const held: Route[] = [];
  let seen = 0;
  const pattern = `**${STATE_PATH}`;
  function hold(route: Route): void {
    seen += 1;
    held.push(route);
  }
  await ctx.page.route(pattern, hold);
  return {
    count: () => seen,
    reached: (n) => waitFor(async () => seen >= n),
    async answer(body) {
      const route = held.shift();
      if (route === undefined) {
        throw new Error("No poll is held.");
      }
      await giveBody(route, body);
    },
    end: () => ctx.page.unroute(pattern, hold),
  };
}

async function giveBody(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: HTTP_OK,
    contentType: "application/json",
    headers: { "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  });
}

/**
 * Answers every later poll with a 200 and the body given last, unchecked: a body the contract forbids,
 * which `ctx.answer` refuses on purpose. `end` gives the polls back to `ctx.answer`.
 */
async function answerUnchecked(
  ctx: UiContext,
): Promise<{ give: (body: Json) => void; end: () => Promise<void> }> {
  const pattern = `**${STATE_PATH}`;
  let current: Json = {};
  function answer(route: Route): Promise<void> {
    return giveBody(route, current);
  }
  await ctx.page.route(pattern, answer);
  return {
    give(body) {
      current = body;
    },
    end: () => ctx.page.unroute(pattern, answer),
  };
}

/**
 * Takes the page out of view or brings it back, as the browser tells a page: document.hidden,
 * document.visibilityState, then the visibilitychange event.
 */
async function setInView(ctx: UiContext, inView: boolean): Promise<void> {
  await ctx.page.evaluate(`(() => {
    const seen = ${inView};
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !seen });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => seen ? 'visible' : 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  })()`);
}

/**
 * The alert cases' audio recorder, with an audio system the case can stop: __stopSound() does what iOS
 * does when the app leaves the screen. With \`mute\` true it never starts at all, however often the page
 * asks, as in a browser that gives no sound.
 */
function stoppableAudio(mute: boolean): string {
  return `${AUDIO_SPY}
(() => {
  const made = [];
  const Base = window.AudioContext;
  class Stoppable extends Base {
    constructor() { super(); this.onstatechange = null; this.listeners = []; made.push(this); }
    addEventListener(type, listener) { if (type === 'statechange') { this.listeners.push(listener); } }
    tell() { const e = new Event('statechange'); this.onstatechange?.(e); for (const l of this.listeners) { l.call(this, e); } }
    resume() {
      if (${mute}) { return new Promise(() => undefined); }
      const resumed = super.resume();
      this.tell();
      return resumed;
    }
  }
  window.AudioContext = Stoppable;
  window.webkitAudioContext = Stoppable;
  window.__stopSound = () => { for (const c of made) { c.state = 'interrupted'; c.tell(); } };
})();
`;
}

export type { HeldPolls };
export { answerUnchecked, holdPolls, setInView, stoppableAudio };
