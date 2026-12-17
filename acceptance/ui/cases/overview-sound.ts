// Overview checks, the bell when the audio system misbehaves (localswim #0095): sound that stops and
// comes back (UX-223), sound that never comes (UX-224), and Alerts on again at the next load (UX-222).
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import {
  AUDIO_SPY,
  asking,
  bellOf,
  calm,
  heard,
  tapBell,
  tapElsewhere,
} from "./overview-alerts.ts";
import { openWith, pollOnce } from "./overview-kit.ts";
import { stoppableAudio } from "./overview-stand-ins.ts";

const DIMMED = { label: "Alerts on, tap anywhere for sound", strength: 0.5 };
const FULL = { label: "Alerts on", strength: 1 };
const OFF = { label: "Alerts off", strength: 1 };
/** A bell still dimmed this long after a tap on it turns Alerts off on the next tap (UX-224). */
const BELL_WAIT_MS = 1500;
const MARGIN_MS = 100;

async function bellReads(ctx: UiContext, want: typeof FULL, when: string): Promise<void> {
  const { label, strength } = await bellOf(ctx);
  assert.deepEqual({ label, strength }, want, when);
}

const soundCases: UiCase[] = [
  {
    ids: ["UX-223", "UX-224"],
    title:
      "When the audio system stops, the bell dims and the next tap anywhere brings sound back for the next ask",
    async run(ctx) {
      await ctx.page.addInitScript(stoppableAudio(false));
      await openWith(ctx, calm(ctx));
      await tapElsewhere(ctx);
      await bellReads(ctx, FULL, "Sound is live.");
      await ctx.page.evaluate("window.__stopSound()");
      await bellReads(ctx, DIMMED, "The bell says sound has stopped.");
      await tapElsewhere(ctx);
      await bellReads(ctx, FULL, "One tap brings it back.");
      assert.deepEqual((await heard(ctx)).tones, [], "The tap itself plays nothing.");
      ctx.answer({ body: asking(ctx) });
      await pollOnce(ctx);
      assert.equal((await heard(ctx)).tones.length, 2, "The next ask chimes.");
      // Sound that came back ends the 1.5 s wait of the tap that asked for it. So a bell that dims again
      // gets a fresh first tap, however long ago the last one was, and never turns Alerts off.
      await ctx.page.evaluate("window.__stopSound()");
      await tapBell(ctx);
      await bellReads(ctx, FULL, "A tap on the dimmed bell brings it back too.");
      await ctx.page.evaluate("window.__stopSound()");
      await ctx.advance(2 * BELL_WAIT_MS);
      await tapBell(ctx);
      await bellReads(ctx, FULL, "And so does the next one, the next time it dims.");
    },
  },
  {
    ids: ["UX-224"],
    title:
      "On a browser that never gives sound, a second tap on the dimmed bell within 1.5 s leaves Alerts on, and one after it turns them off",
    async run(ctx) {
      await ctx.page.addInitScript(stoppableAudio(true));
      await openWith(ctx, calm(ctx));
      await tapBell(ctx);
      await bellReads(ctx, DIMMED, "The first tap asks for sound, and none comes.");
      await ctx.advance(BELL_WAIT_MS - MARGIN_MS);
      await tapBell(ctx);
      await bellReads(ctx, DIMMED, "A tap inside 1.5 s only asks again.");
      await ctx.advance(2 * MARGIN_MS);
      await tapBell(ctx);
      await bellReads(ctx, OFF, "A tap 1.5 s after the first turns Alerts off.");
      await tapBell(ctx);
      await bellReads(ctx, DIMMED, "And the next turns them on, still waiting for sound.");
    },
  },
  {
    ids: ["UX-222"],
    title: "Alerts turned off are on again the next time the page opens",
    async run(ctx) {
      await ctx.page.addInitScript(AUDIO_SPY);
      await openWith(ctx, calm(ctx));
      await tapElsewhere(ctx);
      await tapBell(ctx);
      await bellReads(ctx, OFF, "Off.");
      await pollOnce(ctx);
      await bellReads(ctx, OFF, "Off for as long as the page is open.");
      await openWith(ctx, calm(ctx));
      await bellReads(ctx, DIMMED, "On at the next load, waiting for a tap.");
    },
  },
];

export { soundCases };
