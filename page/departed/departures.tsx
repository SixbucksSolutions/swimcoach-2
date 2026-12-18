// A display whose milestone left the board while it was on screen (UX-187 to UX-189; docs/design.md, section 2.16):
// the notice, the countdown from 5, the way back, and the milestone that comes back. The frame draws the display's
// dimming and its dot from DisplayEntry.departed; this part decides which displays are departed and draws the notice.
//
// The countdown is timed with performance.now() and setTimeout, which the suite's clock controls (page-hooks.md,
// "The clock"): it is an interval of the page's own, not a time from the board.
//
// The notice fades in as it appears, over 0.3 s ease-out, as a move made with animate() (page-hooks.md, "A move"),
// and lands at once under reduced motion (brand.md section 6). No document gives the fade, so it was measured on
// 1.0's own page (localswim #0135): an opacity fade of the box and its words together, in place.
import type { JSX } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
import type { StateBody } from "../../shared/contract.ts";
import type { DisplayKey, PageApi } from "../frame/api.ts";
import { OVERVIEW } from "../frame/api.ts";
import type { Departures, DisplayEntry } from "./api.ts";
import { COUNTDOWN_MS, nextEntries, nextTickMs, secondsLeft, titleOf } from "./model.ts";

interface Countdown {
  readonly endsAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** The countdown has run out or the notice was tapped: the viewer is on the way back. */
  ending: boolean;
  /** The notice has been drawn, and faded in unless motion was reduced. */
  shown: boolean;
}

/** The notice's fade-in as it appears. */
const FADE_IN: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const FADE_IN_TIMING: KeyframeAnimationOptions = { duration: 300, easing: "ease-out", delay: 0 };

export function createDepartures(page: PageApi): Departures {
  const countdowns = new Map<DisplayKey, Countdown>();
  const listeners = new Map<DisplayKey, Set<() => void>>();

  function tell(key: DisplayKey): void {
    for (const listener of listeners.get(key) ?? []) {
      listener();
    }
  }

  function leftMs(countdown: Countdown): number {
    return countdown.endsAt - performance.now();
  }

  function schedule(key: DisplayKey, countdown: Countdown): void {
    countdown.timer = setTimeout(() => tick(key), nextTickMs(leftMs(countdown)));
  }

  function tick(key: DisplayKey): void {
    const countdown = countdowns.get(key);
    if (countdown === undefined) {
      return;
    }
    countdown.timer = null;
    if (leftMs(countdown) <= 0) {
      void back(key);
      return;
    }
    tell(key);
    schedule(key, countdown);
  }

  function stop(countdown: Countdown): void {
    if (countdown.timer !== null) {
      clearTimeout(countdown.timer);
      countdown.timer = null;
    }
  }

  /**
   * The way back (UX-188): a viewer still on the departed display goes to the overview, a glide or under reduced motion
   * a jump, and then the display and its dot go. A viewer who moved to another display stays there.
   */
  async function back(key: DisplayKey): Promise<void> {
    const countdown = countdowns.get(key);
    if (countdown === undefined || countdown.ending) {
      return;
    }
    stop(countdown);
    countdown.ending = true;
    if (page.inView() === key) {
      await page.go(OVERVIEW);
    }
    if (countdowns.get(key) !== countdown) {
      return;
    }
    countdowns.delete(key);
    page.redraw();
  }

  function next(prev: readonly DisplayEntry[], body: StateBody, viewing: DisplayKey): readonly DisplayEntry[] {
    const entries = nextEntries(prev, body, viewing, new Set(countdowns.keys()));
    const departed = new Set(entries.filter((entry) => entry.departed).map((entry) => entry.key));
    for (const [key, countdown] of countdowns) {
      if (!departed.has(key)) {
        // Its milestone came back (UX-189): the notice and the dimming go, and the viewer stays.
        stop(countdown);
        countdowns.delete(key);
      }
    }
    for (const key of departed) {
      if (!countdowns.has(key)) {
        const countdown: Countdown = {
          endsAt: performance.now() + COUNTDOWN_MS,
          timer: null,
          ending: false,
          shown: false,
        };
        countdowns.set(key, countdown);
        schedule(key, countdown);
      }
    }
    return entries;
  }

  function listen(key: DisplayKey, listener: () => void): () => void {
    let set = listeners.get(key);
    if (set === undefined) {
      set = new Set();
      listeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) {
        listeners.delete(key);
      }
    };
  }

  /**
   * Fades the notice in the first time it is drawn for a departure, in the task of the render() that draws it: a ref
   * is called as Preact puts the element in, so no frame shows it before its fade.
   */
  function appeared(countdown: Countdown, note: HTMLElement | null): void {
    if (note === null || countdown.shown) {
      return;
    }
    countdown.shown = true;
    if (!page.reducedMotion()) {
      note.animate(FADE_IN, FADE_IN_TIMING);
    }
  }

  /**
   * The .gone-note above a departed display's .back: the whole notice is the way back (UX-187, UX-188). It draws again
   * at each tick of its countdown, as every part's component draws between polls: it counts the times it was told, and
   * listens from the moment Preact puts it in until it is taken out (alerts' Bell does the same).
   */
  function Notice(props: { readonly entry: DisplayEntry }): JSX.Element | null {
    const { entry } = props;
    const [, setTicks] = useState(0);
    useLayoutEffect(() => listen(entry.key, () => setTicks((ticks) => ticks + 1)), [entry.key]);
    const countdown = countdowns.get(entry.key);
    if (!entry.departed || countdown === undefined) {
      return null;
    }
    return (
      <div class="gone-note" ref={(note) => appeared(countdown, note)}>
        <button type="button" onClick={() => void back(entry.key)}>
          {titleOf(entry)} is off the board · back to all projects in <b>{secondsLeft(leftMs(countdown))}</b> s
        </button>
      </div>
    );
  }

  return { next, Notice };
}
