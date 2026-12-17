// What the chime is (localswim #0096; UX-266): its two pitches, their timing and how loud they are, and the
// vibration where a browser has one. Web Audio is replaced by a recorder, as in overview-alerts.ts, which
// proves WHEN the page chimes; this one keeps times and loudness too. That it is heard is a manual check.
import assert from "node:assert/strict";
import type { UiCase } from "../types.ts";
import { asking, calm, tapElsewhere } from "./overview-alerts.ts";
import { near, openWith, pollOnce } from "./overview-kit.ts";
import { probe } from "./overview-probe.ts";

/** The recorder's clock stands at 10 s, so a time given from 0 instead of from now shows. */
const NOW = 10;
const MS = 0.001;

const RECORDER = `
(() => {
  window.__chime = { tones: [], buzzes: [] };
  class Param {
    constructor(first) { this.sets = []; this.first = first; }
    get value() { return this.sets.at(-1)?.value ?? this.first; }
    set value(v) { this.sets.push({ value: v, at: ${NOW} }); }
    at(value, at) { this.sets.push({ value, at }); return this; }
    setValueAtTime(v, t) { return this.at(v, t); }
    linearRampToValueAtTime(v, t) { return this.at(v, t); }
    exponentialRampToValueAtTime(v, t) { return this.at(v, t); }
    cancelScheduledValues() { return this; }
  }
  class Node { connect(next) { this.next = next; return next; } disconnect() { return undefined; } }
  class Recorder {
    constructor() { this.currentTime = ${NOW}; this.state = "suspended"; this.destination = new Node(); }
    resume() { this.state = "running"; return Promise.resolve(); }
    createGain() { const g = new Node(); g.gain = new Param(1); return g; }
    createOscillator() {
      const o = new Node();
      o.type = "sine";
      o.frequency = new Param(440);
      o.detune = new Param(0);
      o.start = (when = ${NOW}) => { o.from = when; window.__chime.tones.push(o); };
      o.stop = (when = ${NOW}) => { o.to = when; };
      return o;
    }
  }
  window.AudioContext = Recorder;
  window.webkitAudioContext = Recorder;
  Object.defineProperty(navigator, "vibrate", { value: (pattern) => window.__chime.buzzes.push(pattern) });
})();
`;

interface Loudness {
  readonly value: number;
  readonly at: number;
}

/** One tone the page started: its wave, pitch, start and end, and the loudness it was given. */
interface Tone {
  readonly wave: string;
  readonly hz: number;
  readonly from: number;
  readonly to: number;
  readonly loudness: readonly Loudness[];
}

const HEARD = `({
  tones: window.__chime.tones.map((o) => ({
    wave: o.type, hz: o.frequency.value, from: o.from, to: o.to, loudness: o.next?.gain?.sets ?? [],
  })),
  buzzes: window.__chime.buzzes,
})`;

/** Asserts one tone: its pitch, when it starts after the chime does, and the shape of its loudness. */
function expectTone(tone: Tone | undefined, hz: number, after: number): void {
  assert.ok(tone, `There is a tone of ${hz} Hz.`);
  assert.equal(tone.wave, "sine", `${hz} Hz: the wave`);
  assert.equal(tone.hz, hz, "The pitch, in Hz");
  near(tone.from, NOW + after, MS, `${hz} Hz: the start`);
  near(tone.to - tone.from, 0.22, MS, `${hz} Hz: the length`);
  const [loudest] = [...tone.loudness].sort((a, b) => b.value - a.value);
  near(loudest?.value ?? 0, 0.25, MS, `${hz} Hz: the loudest gain`);
  near((loudest?.at ?? 0) - tone.from, 0.02, MS, `${hz} Hz: the rise`);
  const last = tone.loudness.at(-1);
  near(last?.value ?? 1, 0, MS, `${hz} Hz: the gain it fades to`);
  near((last?.at ?? 0) - tone.from, 0.2, MS, `${hz} Hz: the end of the fade`);
}

const chimeCases: UiCase[] = [
  {
    ids: ["UX-266"],
    title:
      "The chime is a sine tone of 740 Hz, then one of 990 Hz 0.22 s later, with a vibration where the browser has one",
    async run(ctx) {
      await ctx.page.addInitScript(RECORDER);
      await openWith(ctx, calm(ctx));
      await tapElsewhere(ctx);
      ctx.answer({ body: asking(ctx) });
      await pollOnce(ctx);
      const { tones, buzzes } = await probe<{ tones: Tone[]; buzzes: number[][] }>(ctx.page, HEARD);
      assert.equal(tones.length, 2, "Two tones.");
      expectTone(tones[0], 740, 0);
      expectTone(tones[1], 990, 0.22);
      assert.deepEqual(buzzes, [[200, 100, 200]], "One vibration: on, off, on, in ms.");
    },
  },
];

export { chimeCases };
