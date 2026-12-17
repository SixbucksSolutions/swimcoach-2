// Throwaway spike for localswim #0118: polls a stub every 5 s and draws the cards with Preact.
//
// The poll's answer is drawn with Preact's synchronous `render()`, in the same task that read it. The moves are
// worked out around that call: every card's place is read before it and after it, and each card whose place changed
// is moved with `element.animate()` from the old place to the new one. A card that left is kept, by the same key, as
// a `.ghost` at its old place until its exit has played.

import { render } from "preact";
import { App, type Ghost, type State } from "./app";

const STATE_PATH = "/api/2026-12-15/state";
const POLL_MS = 5000;
const POLL_TIMEOUT_MS = 8000;
const PHASE_MS = 300;
const BREATH_MS = 2000;

const root = document.getElementById("app");
if (!root) throw new Error("No #app");
const app: HTMLElement = root;

let current: State | null = null;
const leaving = new Map<string, Ghost>();
let polling = false;
let polls = 0;

declare global {
  interface Window {
    /** How many polls have ended, good or not. The test waits on it. */
    __polls: number;
  }
}
window.__polls = 0;

function draw(): void {
  render(<App state={current} ghosts={[...leaving.values()]} />, app);
}

interface Place {
  el: HTMLElement;
  index: number;
  rect: DOMRect;
  offsetTop: number;
}

/** Every card's element and place, by id. Reading places changes nothing in the document. */
function places(): Map<string, Place> {
  const out = new Map<string, Place>();
  let index = 0;
  for (const el of app.querySelectorAll<HTMLElement>(".cards > .pc")) {
    const id = el.dataset.id;
    if (id) out.set(id, { el, index, rect: el.getBoundingClientRect(), offsetTop: el.offsetTop });
    index++;
  }
  return out;
}

function breathOf(el: Element | null): Animation | undefined {
  return el?.getAnimations().find((a) => a instanceof CSSAnimation);
}

/**
 * UX-233: a good poll takes the dot's breath back by whole cycles, and GO TO KEYBOARD takes the dot's clock.
 *
 * Done with `startTime`, not `currentTime`: a breath that has just been created is still pending, and WebKit settles a
 * `currentTime` set on it a frame later, a few ms off. A `startTime` set on it settles it at once, before any paint.
 */
function stepBreaths(): void {
  const dot = breathOf(app.querySelector("#health i"));
  if (!dot) return;
  if (dot.startTime === null) dot.startTime = document.timeline.currentTime;
  const start = dot.startTime as number;
  const whole = Math.floor((dot.currentTime as number) / BREATH_MS) * BREATH_MS;
  if (whole > 0) dot.startTime = start + whole;
  const kbd = breathOf(app.querySelector(".pc.kbd"));
  if (kbd && kbd.startTime !== dot.startTime) kbd.startTime = dot.startTime;
}

function apply(next: State): void {
  const first = current === null;
  const before = places();
  const nextIds = new Set(next.cards.map((c) => c.id));

  const exits: string[] = [];
  if (current) {
    for (const card of current.cards) {
      const was = before.get(card.id);
      if (!nextIds.has(card.id) && was) {
        leaving.set(card.id, { card, top: was.offsetTop, index: was.index });
        exits.push(card.id);
      }
    }
  }
  // A card that comes back while its ghost is still leaving takes its element back.
  for (const id of nextIds) leaving.delete(id);

  current = next;
  draw();
  stepBreaths();
  if (first || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const after = places();
  const glides: { el: HTMLElement; dy: number }[] = [];
  const arrivals: Place[] = [];
  for (const card of next.cards) {
    const now = after.get(card.id);
    if (!now) continue;
    const was = before.get(card.id);
    if (!was) arrivals.push(now);
    else if (was.rect.top !== now.rect.top) glides.push({ el: now.el, dy: was.rect.top - now.rect.top });
  }

  // UX-181: every exit together, then one glide, then every arrival, skipping a phase with nothing in it.
  let delay = 0;
  for (const id of exits) {
    const ghost = after.get(id);
    const entry = leaving.get(id);
    if (!ghost || !entry) continue;
    const exit = ghost.el.animate(
      [{ transform: "none" }, { transform: `translateX(${Math.ceil(innerWidth - ghost.rect.left)}px)` }],
      { duration: PHASE_MS, easing: "ease-in", delay },
    );
    // Removed in the finish event, which comes before the frame is painted, so the ghost never shows back in place.
    exit.addEventListener("finish", () => {
      if (leaving.get(id) !== entry) return;
      leaving.delete(id);
      draw();
    });
  }
  if (exits.length > 0) delay += PHASE_MS;
  for (const { el, dy } of glides) {
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
      duration: PHASE_MS,
      easing: "ease-in-out",
      delay,
      fill: "backwards",
    });
  }
  if (glides.length > 0) delay += PHASE_MS;
  for (const { el, rect } of arrivals) {
    el.animate([{ transform: `translateX(${-Math.ceil(rect.right)}px)` }, { transform: "none" }], {
      duration: PHASE_MS,
      easing: "ease-out",
      delay,
      fill: "backwards",
    });
  }
}

async function poll(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    const res = await fetch(STATE_PATH, { signal: AbortSignal.timeout(POLL_TIMEOUT_MS) });
    if (res.ok) apply((await res.json()) as State);
  } catch {
    // A failed poll changes nothing in this spike.
  } finally {
    polling = false;
    window.__polls = ++polls;
  }
}

draw();
void poll();
setInterval(() => void poll(), POLL_MS);
