// The bell's rules (UX-191, UX-222, UX-223, UX-224): what a tap on it does, and how it looks. Pure, so Node tests it as
// it is. Whether sound is live is the audio context's, read by the caller each time and passed in.

/** A bell still dimmed this long after a tap on it turns Alerts off on the next tap on it (UX-224). */
export const BELL_WAIT_MS = 1500;

export interface BellState {
  /** Alerts on or off. On at every load, and never stored (UX-222). */
  readonly on: boolean;
  /**
   * When a tap on the bell first asked for sound and none came, in ms of performance.now(), or null (UX-224). The
   * tap that turns the off bell on counts, as does the first tap on the dimmed bell.
   */
  readonly askedAt: number | null;
  /** A tap on the dimmed bell asked for sound, and the chime that confirms it plays once sound is live (UX-224). */
  readonly confirm: boolean;
}

export const FIRST_BELL: BellState = { on: true, askedAt: null, confirm: false };

/** The bell's three looks: off, on at full strength, and on at half strength while sound waits for a tap. */
export type BellLook = "off" | "on" | "waiting";

export const BELL_LABEL: Readonly<Record<BellLook, string>> = {
  off: "Alerts off",
  on: "Alerts on",
  waiting: "Alerts on, tap anywhere for sound",
};

export function bellLook(state: BellState, live: boolean): BellLook {
  if (!state.on) {
    return "off";
  }
  return live ? "on" : "waiting";
}

export interface BellTap {
  readonly state: BellState;
  /** Whether the tap asks the audio system for sound. */
  readonly ask: boolean;
}

/**
 * A tap on the bell. The off bell turns Alerts on and asks for sound; the full-strength on bell turns them off; the
 * dimmed bell asks for sound and never turns them off, unless it is still dimmed 1.5 s after the first tap on the bell
 * that asked (UX-224).
 */
export function tapBell(state: BellState, live: boolean, nowMs: number): BellTap {
  if (!state.on) {
    return { state: { on: true, askedAt: live ? null : nowMs, confirm: false }, ask: true };
  }
  if (live) {
    return { state: { on: false, askedAt: null, confirm: false }, ask: false };
  }
  if (state.askedAt !== null && nowMs - state.askedAt >= BELL_WAIT_MS) {
    return { state: { on: false, askedAt: null, confirm: false }, ask: false };
  }
  return { state: { on: true, askedAt: state.askedAt ?? nowMs, confirm: true }, ask: true };
}

/**
 * A tap or key anywhere but the bell. It asks for sound and plays nothing itself (UX-223): a confirming chime that a
 * tap on the bell asked for, and that has not played, is over.
 */
export function tapElsewhere(state: BellState): BellState {
  return state.confirm ? { ...state, confirm: false } : state;
}

export interface SoundCame {
  readonly state: BellState;
  /** Whether to play the chime that confirms a tap on the dimmed bell. */
  readonly chime: boolean;
}

/**
 * Sound is live. It ends the 1.5 s wait of the tap that asked for it, so a bell that dims again later gets a fresh
 * first tap, and it plays the confirming chime if a tap on the dimmed bell asked for it.
 */
export function soundCame(state: BellState): SoundCame {
  return { state: { on: state.on, askedAt: null, confirm: false }, chime: state.on && state.confirm };
}
