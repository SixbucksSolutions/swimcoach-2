// page/frame/api.ts — shared file. What every page part is given.
import type { StateBody } from "../../shared/contract.ts";

/** The health box's states. "waiting" is the ellipsis box before the first good poll. */
export type Health = "waiting" | "live" | "stale" | "offline" | "signin";

/** "tablet" is UX-216's mark; a laptop has a fine pointer; a phone is everything else. */
export type Device = "phone" | "tablet" | "laptop";

/** A display: the overview, or one milestone by milestoneKey() of shared/contract.ts. */
export type DisplayKey = string;
export const OVERVIEW: DisplayKey = "*all*";

export type Unsubscribe = () => void;

/** Called around each synchronous render() that draws the strip, in its task. */
export interface DrawHooks {
  /** Just before render(): the DOM still shows the last drawing. */
  readonly before?: () => void;
  /** Just after render(): the DOM shows the new one. */
  readonly after?: () => void;
}

export interface PageApi {
  readonly device: Device;
  /** prefers-reduced-motion: reduce, read at the time of the call. */
  reducedMotion(): boolean;
  /** document.hidden, read at the time of the call. */
  hidden(): boolean;
  /**
   * The page's clock in epoch seconds: the last good body's now, aged by the time since it was read; Date before the
   * first.
   */
  now(): number;
  /** The last good body, or null before the first. */
  board(): StateBody | null;
  health(): Health;
  /** The display most in view. */
  inView(): DisplayKey;
  /** Glides to a display, or jumps under reduced motion (UX-281). Resolves once it is at rest there. */
  go(key: DisplayKey): Promise<void>;
  /** Draws the strip of displays again from the last good body, as after a poll. */
  redraw(): void;
  /** After a good poll's body is drawn. `first` is true for the first good poll of this load. */
  onGoodPoll(listener: (body: StateBody, first: boolean) => void): Unsubscribe;
  onHealth(listener: (health: Health) => void): Unsubscribe;
  /** A touchstart, pointerdown or keydown anywhere, in the capture phase. A lone scripted click is none. */
  onGesture(listener: (event: Event) => void): Unsubscribe;
  /** visibilitychange on document, with !document.hidden. */
  onVisible(listener: (visible: boolean) => void): Unsubscribe;
  /**
   * Around every render() of the strip, a poll's or redraw()'s. A part reads places here, never through component
   * state, hooks or a layout effect (docs/proofs/preact.md, rule 4).
   */
  onDraw(hooks: DrawHooks): Unsubscribe;
  /** In the task that changes #warn's text, once the text is in: the line's room was `before` px and is `after` px. */
  onWarn(listener: (before: number, after: number) => void): Unsubscribe;
}

/** The class the frame breathes while the box says LIVE (UX-211, UX-233). The overview puts it on GO TO KEYBOARD. */
export const BREATH_CLASS = "breath";
