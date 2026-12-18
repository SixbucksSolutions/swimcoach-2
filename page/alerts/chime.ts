// The chime (UX-266, docs/brand.md section 9): two sine tones, 740 Hz and then 990 Hz 0.22 s later, each with a gain of
// its own, and a vibration where the browser has one. It takes the audio context as an argument, so Node tests it with
// a stand-in.

/** The tones' pitches in Hz, and when each starts after the chime does, in seconds. */
export const TONES: readonly { readonly hz: number; readonly after: number }[] = [
  { hz: 740, after: 0 },
  { hz: 990, after: 0.22 },
];
/** Each tone's loudest gain, and when it gets there. */
export const PEAK = 0.25;
export const RISE_S = 0.02;
/** Each tone fades to near silence by this, and stops at its length. */
export const FADE_S = 0.2;
export const TONE_S = 0.22;
/** Near silence: an exponential ramp cannot reach 0. */
export const QUIET = 0.0001;
/** On, off, on, in ms (UX-266). */
export const BUZZ: readonly number[] = [200, 100, 200];

/** What of an AudioContext the chime uses. */
export interface ChimeContext {
  readonly currentTime: number;
  readonly destination: AudioNode;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
}

/** Plays one tone of `hz` from `at`, on the context's clock. */
function tone(context: ChimeContext, hz: number, at: number): void {
  const oscillator = context.createOscillator();
  oscillator.type = "sine";
  oscillator.frequency.value = hz;
  const gain = context.createGain();
  gain.gain.setValueAtTime(QUIET, at);
  gain.gain.linearRampToValueAtTime(PEAK, at + RISE_S);
  gain.gain.exponentialRampToValueAtTime(QUIET, at + FADE_S);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + TONE_S);
}

/** Plays the chime's two tones, counted from the context's own time now. */
export function playChime(context: ChimeContext): void {
  const now = context.currentTime;
  for (const { hz, after } of TONES) {
    tone(context, hz, now + after);
  }
}

/** Vibrates once for a chime, where the browser can: `navigator.vibrate` is read at the time of use (UX-128). */
export function buzz(nav: { vibrate?: unknown }): void {
  if (typeof nav.vibrate === "function") {
    (nav as { vibrate(pattern: number[]): boolean }).vibrate([...BUZZ]);
  }
}
