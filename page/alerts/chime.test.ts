// The chime's two tones and its vibration (UX-266, UX-128), played on a stand-in audio context.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buzz, type ChimeContext, playChime } from "./chime.ts";

interface Step {
  readonly value: number;
  readonly at: number;
  readonly how: string;
}

interface Played {
  type: string;
  hz: number;
  from: number;
  to: number;
  gain: Step[];
  toDestination: boolean;
}

const NOW = 10;

function standIn(): { readonly context: ChimeContext; readonly played: Played[] } {
  const played: Played[] = [];
  const destination = {};
  const context = {
    currentTime: NOW,
    destination,
    createGain() {
      const steps: Step[] = [];
      const record = (how: string) => (value: number, at: number) => {
        steps.push({ value, at, how });
      };
      return {
        gain: {
          setValueAtTime: record("set"),
          linearRampToValueAtTime: record("linear"),
          exponentialRampToValueAtTime: record("exponential"),
        },
        steps,
        connect(next: unknown) {
          (this as { next?: unknown }).next = next;
        },
      };
    },
    createOscillator() {
      const tone: Played = { type: "", hz: 0, from: -1, to: -1, gain: [], toDestination: false };
      return {
        set type(value: string) {
          tone.type = value;
        },
        frequency: {
          set value(hz: number) {
            tone.hz = hz;
          },
        },
        connect(gain: { steps: Step[]; next?: unknown }) {
          tone.gain = gain.steps;
          queueMicrotask(() => {
            tone.toDestination = gain.next === destination;
          });
        },
        start(at: number) {
          tone.from = at;
          played.push(tone);
        },
        stop(at: number) {
          tone.to = at;
        },
      };
    },
  };
  return { context: context as unknown as ChimeContext, played };
}

function near(actual: number, expected: number, what: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: expected ${expected}, got ${actual}.`);
}

describe("playChime", () => {
  it("plays 740 Hz, then 990 Hz 0.22 s later, each 0.22 s long, from the context's own now (UX-266)", async () => {
    const { context, played } = standIn();
    playChime(context);
    await Promise.resolve();
    assert.deepEqual(
      played.map((t) => [t.type, t.hz]),
      [
        ["sine", 740],
        ["sine", 990],
      ],
    );
    const [low, high] = played as [Played, Played];
    near(low.from, NOW, "The first tone's start");
    near(high.from, NOW + 0.22, "The second tone's start");
    for (const tone of played) {
      near(tone.to - tone.from, 0.22, `${tone.hz} Hz: its length`);
      assert.equal(tone.toDestination, true, `${tone.hz} Hz: its gain goes to the destination`);
    }
  });

  it("rises to a gain of 0.25 in 0.02 s and fades to near silence by 0.2 s (UX-266)", () => {
    const { context, played } = standIn();
    playChime(context);
    for (const tone of played) {
      const [start, peak, end] = tone.gain as [Step, Step, Step];
      assert.equal(tone.gain.length, 3);
      near(start.at, tone.from, "The rise starts with the tone");
      assert.ok(start.value < 0.001, "From near silence.");
      near(peak.value, 0.25, "The loudest gain");
      near(peak.at - tone.from, 0.02, "The rise");
      assert.equal(end.how, "exponential");
      assert.ok(end.value < 0.001, "To near silence.");
      near(end.at - tone.from, 0.2, "The end of the fade");
    }
  });
});

describe("buzz", () => {
  it("vibrates on, off, on where the browser can", () => {
    const buzzes: number[][] = [];
    buzz({ vibrate: (pattern: number[]) => buzzes.push(pattern) });
    assert.deepEqual(buzzes, [[200, 100, 200]]);
  });

  it("does nothing, and throws nothing, where it cannot (UX-128)", () => {
    assert.doesNotThrow(() => buzz({}));
    assert.doesNotThrow(() => buzz({ vibrate: undefined }));
  });
});
