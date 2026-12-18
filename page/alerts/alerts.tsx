// The alerts part (docs/design.md, section 2.13): what a new ask is, the bell, the chime, the jump to the overview and
// the tab's title. It knows the page only through PageApi, and the overview only as OVERVIEW.
import type { JSX } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";
import type { StateBody } from "../../shared/contract.ts";
import type { PageApi } from "../frame/api.ts";
import { OVERVIEW } from "../frame/api.ts";
import type { Alerts } from "./api.ts";
import { asksOf, hasNewAsk, titleFor } from "./asks.ts";
import {
  BELL_LABEL,
  type BellLook,
  type BellState,
  bellLook,
  FIRST_BELL,
  soundCame,
  tapBell,
  tapElsewhere,
} from "./bell.ts";
import { buzz, playChime } from "./chime.ts";

/**
 * The bell's strokes on a 24 unit grid: the bell, its clapper, and the slash that only the off bell has. The clapper
 * and the slash are fitted to 1.0's renders of overview-bell-on and overview-bell-off (design/v1-reference/), pixel
 * by pixel: the clapper's arc has a radius of 1.94 units between the same ends, and the slash runs from 3 to 21 on
 * both axes. Each draws every pixel of 1.0's bell, on both devices (localswim #0147).
 */
const BELL_PATH = "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9";
const CLAPPER_PATH = "M10.3 21a1.94 1.94 0 0 0 3.4 0";
const SLASH_PATH = "M3 3l18 18";

type AudioContextClass = new () => AudioContext;

interface AudioWindow {
  readonly AudioContext?: AudioContextClass;
  readonly webkitAudioContext?: AudioContextClass;
}

/** The bell as it is drawn: #snd, with no text (page-hooks.md, "The Status line"). */
function BellButton(props: { readonly look: BellLook; readonly tap: () => void }): JSX.Element {
  const { look, tap } = props;
  return (
    <button id="snd" type="button" class={look} aria-label={BELL_LABEL[look]} onClick={tap}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={BELL_PATH} />
        <path d={CLAPPER_PATH} />
        {look === "off" ? <path d={SLASH_PATH} /> : null}
      </svg>
    </button>
  );
}

export function createAlerts(page: PageApi): Alerts {
  let bell: BellState = FIRST_BELL;
  let audio: AudioContext | null = null;
  /** The asks of the last good poll, kept while Alerts are off too (UX-238). */
  let asks: ReadonlySet<string> = new Set();
  let drawn: BellLook | null = null;
  const redraws = new Set<() => void>();

  function live(): boolean {
    return audio !== null && audio.state === "running";
  }

  function look(): BellLook {
    return bellLook(bell, live());
  }

  /** Draws the bell again if its look changed. */
  function redraw(): void {
    const now = look();
    if (now !== drawn) {
      drawn = now;
      for (const listener of redraws) {
        listener();
      }
    }
  }

  function chime(): void {
    if (audio === null || !live()) {
      return;
    }
    playChime(audio);
    try {
      buzz(navigator);
    } catch {
      // A browser that refuses to vibrate still chimes (UX-128).
    }
  }

  /** The audio context's state was looked at again: on a statechange, a resume, or a tap. */
  function soundChanged(): void {
    if (live()) {
      const came = soundCame(bell);
      bell = came.state;
      if (came.chime) {
        chime();
      }
    }
    redraw();
  }

  /** Asks the audio system for sound: one context for the life of the page, resumed at each tap until it runs. */
  function askForSound(): void {
    if (audio === null) {
      const given = window as unknown as AudioWindow;
      const Context = given.AudioContext ?? given.webkitAudioContext;
      if (Context === undefined) {
        return;
      }
      try {
        audio = new Context();
      } catch {
        return;
      }
      audio.onstatechange = soundChanged;
    }
    if (audio.state !== "running") {
      try {
        const resumed = audio.resume() as Promise<void> | undefined;
        resumed?.then(soundChanged, () => undefined);
      } catch {
        // Sound stays off; the bell stays dimmed and the next tap asks again (UX-223).
      }
    }
    soundChanged();
  }

  function tap(): void {
    // A local interval between two of the viewer's own taps, so performance.now(), not the board's time (design 3.1).
    const tapped = tapBell(bell, live(), performance.now());
    bell = tapped.state;
    if (tapped.ask) {
      askForSound();
    } else {
      redraw();
    }
  }

  function goodPoll(body: StateBody, first: boolean): void {
    setTitle(body);
    const next = asksOf(body);
    const alert = !first && bell.on && hasNewAsk(asks, next);
    asks = next;
    if (alert) {
      chime();
      void page.go(OVERVIEW);
    }
  }

  page.onGoodPoll(goodPoll);
  page.onGesture((event) => {
    // A tap on the bell is the bell's own: its click asks for sound, so its pointerdown must not ask first (UX-224).
    const target = event.target;
    if (target instanceof Element && target.closest("#snd") !== null) {
      const key = event instanceof KeyboardEvent ? event.key : null;
      if (key === null || key === "Enter" || key === " ") {
        return;
      }
    }
    bell = tapElsewhere(bell);
    askForSound();
  });
  setTitle(page.board());
  drawn = look();

  /**
   * The bell draws again when its look changes between polls, as every part's component does: it counts the times it
   * was told, and listens from the moment Preact puts it in until it is taken out (departed's Notice does the same).
   */
  function Bell(): JSX.Element {
    const [, setTicks] = useState(0);
    useLayoutEffect(() => {
      const listener = (): void => setTicks((ticks) => ticks + 1);
      redraws.add(listener);
      return () => {
        redraws.delete(listener);
      };
    }, []);
    return <BellButton look={look()} tap={tap} />;
  }

  return { Bell };
}

/** Sets the tab's title, only when it changes: a steady poll touches no node (page-hooks.md, "Mechanisms"). */
function setTitle(body: StateBody | null): void {
  const title = titleFor(body);
  if (document.title !== title) {
    document.title = title;
  }
}
