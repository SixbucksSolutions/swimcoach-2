// The page's frame: the reveal, the poll, the health box, the Status line, the strip of displays and its dots, the
// device and its scale, and the breath (docs/design.md, section 2.10). It reaches every other page part only through
// their faces, which page/main.tsx hands it.
//
// A poll is drawn with Preact's synchronous render(), from the poll's own code, and every part reads places around
// it through onDraw and onWarn (docs/proofs/preact.md, rule 4).
//
// Every decision it makes is in a pure module beside it, which Node tests: answer.ts, breath.ts, device.ts, fade.ts,
// health.ts, poll.ts, reloads.ts and strip.ts. This file holds the page's state and applies those decisions to it.
import { render } from "preact";
import type { StateBody } from "../../shared/contract.ts";
import { STATE_PATH } from "../../shared/contract.ts";
import type { DisplayEntry } from "../departed/api.ts";
import { type AnswerKind, answerKind, readBody } from "./answer.ts";
import type { Device, DisplayKey, DrawHooks, Health, PageApi, Unsubscribe } from "./api.ts";
import { BREATH_CLASS, OVERVIEW } from "./api.ts";
import { isBreath, rewoundStart } from "./breath.ts";
import { deviceOf, PHONE_VIEWPORT, tabletViewport } from "./device.ts";
import { fadeIn, fadeTiming, healthStep, IN, OUT, warnFadesOut } from "./fade.ts";
import { type HealthView, healthView, healthWord } from "./health.ts";
import {
  afterRefusal,
  boardSeconds,
  DRAW_RETRY_MS,
  heldFirst,
  POLL_MS,
  POLL_TIMEOUT_MS,
  pollResult,
  REVEAL_CAP_MS,
  readyToReveal,
  TICK_MS,
} from "./poll.ts";
import { claimReload, type ReloadReason } from "./reloads.ts";
import { arrowStep, displaysFor, glideEnded, heldIndex, restIndex } from "./strip.ts";
import { Dots, type Parts, StatusLine, Strip } from "./views.tsx";

export type { Parts } from "./views.tsx";

export interface Frame {
  readonly page: PageApi;
  /** Draws the Status line and the strip, and starts the poll. Called once, before DOMContentLoaded. */
  start(parts: Parts): void;
}

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`index.html has no ${selector}.`);
  }
  return found;
}

function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** UX-216, as deviceOf() decides it from this screen and pointer. */
function detectDevice(): Device {
  const shorter = Math.min(screen.width, screen.height);
  return deviceOf(matchMedia("(pointer: coarse)").matches, matchMedia("(pointer: fine)").matches, shorter);
}

/** UX-220, UX-221: puts the tablet's viewport on its screen, as tabletViewport() works it out. */
function fitTablet(meta: HTMLMetaElement): void {
  const landscape = matchMedia("(orientation: landscape)").matches;
  const content = tabletViewport(screen.width, screen.height, landscape);
  if (meta.content !== content) {
    meta.content = content;
  }
}

/** A breath: the CSS animation on an element that breath.ts names one, if it has one. */
function breathOf(target: Element): Animation | undefined {
  return target.getAnimations().find((animation) => animation instanceof CSSAnimation && isBreath(animation.animationName));
}

/**
 * Starts a breath again whose 40 cycles have run out, as on a page that froze for 80 s (UX-233). A finished CSS
 * animation leaves getAnimations(), so its startTime can no longer be set: the element's style starts a new one.
 */
function startEnded(target: Element): void {
  if (!(target instanceof HTMLElement || target instanceof SVGElement)) {
    return;
  }
  if (getComputedStyle(target).animationName === "none" || breathOf(target) !== undefined) {
    return;
  }
  target.style.animationName = "none";
  void getComputedStyle(target).animationName;
  target.style.removeProperty("animation-name");
  if (target.getAttribute("style") === "") {
    target.removeAttribute("style");
  }
}

function timelineNow(): number | null {
  const now = document.timeline.currentTime;
  return typeof now === "number" ? now : null;
}

export function createFrame(): Frame {
  const startedMs = Date.now();
  const root = document.documentElement;
  const meta = element("meta[name=viewport]") as HTMLMetaElement;
  const phone = element("#phone");
  const header = element("#phone > header");
  const warn = element("#warn");
  const pages = element("#pages");
  const dots = element("#dots");

  const device = detectDevice();
  if (device === "tablet") {
    root.classList.add("tablet");
    fitTablet(meta);
  } else if (meta.content !== PHONE_VIEWPORT) {
    meta.content = PHONE_VIEWPORT;
  }

  const goodPollListeners = new Set<(body: StateBody, first: boolean) => void>();
  const healthListeners = new Set<(health: Health) => void>();
  const gestureListeners = new Set<(event: Event) => void>();
  const visibleListeners = new Set<(visible: boolean) => void>();
  const drawHooks = new Set<DrawHooks>();
  const warnListeners = new Set<(before: number, after: number) => void>();

  let parts: Parts | null = null;
  let body: StateBody | null = null;
  let readAtMs = 0;
  let goodMs: number | null = null;
  let signIn = false;
  /** None before the first good poll (displaysFor). */
  let entries: readonly DisplayEntry[] = [];
  let lit = 0;
  let shown: HealthView = { health: "waiting", warn: "", gray: false };
  let fading = false;
  let revealed = false;
  let finger = false;
  /** A good poll whose draw waits for the finger to lift: whether it was the first. */
  let heldPoll: boolean | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pollOpen = false;
  let firstPollEnded = false;
  let fontReady = false;
  let domReady = document.readyState !== "loading";
  let revealing = false;
  let glideDone: (() => void) | null = null;
  /** The left of the display that go() glides to: its promise settles there, or at scrollend anywhere. */
  let glideTarget = 0;

  function subscribe<T>(set: Set<T>, item: T): Unsubscribe {
    set.add(item);
    return () => {
      set.delete(item);
    };
  }

  function width(): number {
    return pages.clientWidth;
  }

  /** The display at rest under the strip's scroll, or the one most in view during a glide. */
  function restAt(): number {
    return restIndex(pages.scrollLeft, width(), entries.length);
  }

  function boardNow(): number {
    return boardSeconds(body, readAtMs, Date.now());
  }

  // ---- the strip ----

  function drawDots(): void {
    lit = restAt();
    render(<Dots entries={entries} lit={lit} tap={(key) => void page.go(key)} />, dots);
  }

  function drawStrip(): void {
    if (parts === null) {
      return;
    }
    const viewing = entries[restAt()]?.key ?? OVERVIEW;
    const before = entries;
    entries = displaysFor(entries, body, viewing, parts.departures.next);
    for (const hooks of drawHooks) {
      hooks.before?.();
    }
    render(<Strip parts={parts} page={page} entries={entries} body={body} />, pages);
    // A poll holds the viewer where they are (UX-124): the display in view stays in view.
    const { was, now } = heldIndex(before, entries, viewing);
    if (now !== was && width() > 0) {
      pages.scrollLeft = now * width();
    }
    drawDots();
    followDot();
    for (const hooks of drawHooks) {
      hooks.after?.();
    }
  }

  /** A good poll's draw, held back while a finger is on the displays and tried again every 300 ms (UX-256). */
  function drawPoll(first: boolean): void {
    if (finger) {
      heldPoll = heldFirst(heldPoll, first);
      if (retryTimer === null) {
        retryTimer = setTimeout(retryDraw, DRAW_RETRY_MS);
      }
      return;
    }
    heldPoll = null;
    drawStrip();
    if (body !== null) {
      const drawn = body;
      for (const listener of goodPollListeners) {
        listener(drawn, first);
      }
    }
  }

  function retryDraw(): void {
    retryTimer = null;
    if (heldPoll !== null) {
      drawPoll(heldPoll);
    }
  }

  function go(key: DisplayKey): Promise<void> {
    const index = entries.findIndex((entry) => entry.key === key);
    if (index < 0) {
      return Promise.resolve();
    }
    const left = index * width();
    glideDone?.();
    glideDone = null;
    if (Math.abs(pages.scrollLeft - left) <= 1) {
      return Promise.resolve();
    }
    glideTarget = left;
    const arrived = new Promise<void>((resolve) => {
      glideDone = resolve;
    });
    pages.scrollTo({ left, behavior: reducedMotion() ? "auto" : "smooth" });
    return arrived;
  }

  function step(by: number): void {
    const index = restAt() + by;
    const entry = entries[index];
    if (entry !== undefined) {
      void go(entry.key);
    }
  }

  function home(): void {
    if (page.inView() !== OVERVIEW) {
      void go(OVERVIEW);
    }
  }

  // ---- the breath ----

  /** Puts every other breath on the dot's clock, by its startTime (docs/proofs/preact.md, rule 3). */
  function followDot(): void {
    const dot = breathOf(element("#health i"));
    if (dot === undefined) {
      return;
    }
    if (dot.startTime === null) {
      dot.startTime = timelineNow();
    }
    for (const other of phone.querySelectorAll(`.${BREATH_CLASS}`)) {
      const breath = breathOf(other);
      if (breath !== undefined && breath.startTime !== dot.startTime) {
        breath.startTime = dot.startTime;
      }
    }
  }

  /** A good poll takes the breaths back by whole cycles, so they keep their place in it (UX-233). */
  function restartBreaths(): void {
    const dotTarget = element("#health i");
    for (const target of [dotTarget, ...phone.querySelectorAll(`.${BREATH_CLASS}`)]) {
      startEnded(target);
    }
    const dot = breathOf(dotTarget);
    const now = timelineNow();
    if (dot === undefined || now === null) {
      return;
    }
    const start = dot.startTime;
    if (typeof start === "number") {
      dot.startTime = rewoundStart(now, start);
    }
    followDot();
  }

  // ---- the health box ----

  function warnRoom(): number {
    const style = getComputedStyle(warn);
    if (style.display === "none") {
      return 0;
    }
    return warn.getBoundingClientRect().height + Number.parseFloat(style.marginTop) + Number.parseFloat(style.marginBottom);
  }

  function writeWarn(words: string): void {
    if (warn.textContent === words) {
      return;
    }
    const before = warnRoom();
    warn.textContent = words;
    const after = warnRoom();
    for (const listener of warnListeners) {
      listener(before, after);
    }
  }

  /** Writes a state at once: the box, its word, the warning line and the displays' gray. */
  function write(view: HealthView): void {
    const changed = view.health !== shown.health;
    shown = view;
    const box = element("#health");
    if (box.className !== view.health) {
      box.className = view.health;
      element("#health b").textContent = healthWord(view.health);
    }
    phone.classList.toggle("live", view.health === "live");
    pages.classList.toggle("gray", view.gray);
    writeWarn(view.warn);
    if (view.health === "live") {
      followDot();
    }
    if (changed) {
      for (const listener of healthListeners) {
        listener(view.health);
      }
    }
  }

  function currentView(): HealthView {
    return healthView({ nowMs: Date.now(), startedMs, goodMs, body, boardNow: boardNow(), signIn });
  }

  /**
   * A change of state after the first render fades (UX-274, UX-185): out on the box and its warning line, then the
   * newest state is written in the finish listener of the box's fade-out, and faded in with the displays' gray.
   */
  function showHealth(): void {
    if (fading) {
      return;
    }
    const view = currentView();
    const next = healthStep(view, shown, { revealed, reducedMotion: reducedMotion(), hidden: document.hidden });
    if (next === "same") {
      writeWarn(view.warn);
      pages.classList.toggle("gray", view.gray);
      return;
    }
    if (next === "write") {
      write(view);
      return;
    }
    fading = true;
    const timing = fadeTiming("out");
    const out = element("#health").animate([...OUT], timing);
    if (warnFadesOut(shown)) {
      warn.animate([...OUT], timing);
    }
    out.addEventListener("finish", () => {
      fading = false;
      const before = shown;
      const newest = currentView();
      write(newest);
      const timingIn = fadeTiming("in");
      const fades = fadeIn(before, newest);
      element("#health").animate([...IN], timingIn);
      if (fades.warn) {
        warn.animate([...IN], timingIn);
      }
      if (fades.gray !== null) {
        pages.animate([...fades.gray], timingIn);
      }
    });
  }

  // ---- the poll ----

  function reload(reason: ReloadReason): boolean {
    if (!claimReload(() => window.sessionStorage, reason, Date.now())) {
      return false;
    }
    location.reload();
    return true;
  }

  function good(next: StateBody): void {
    const first = body === null;
    body = next;
    readAtMs = Date.now();
    goodMs = readAtMs;
    signIn = false;
    showHealth();
    restartBreaths();
    drawPoll(first);
  }

  function failed(): void {
    showHealth();
  }

  async function poll(): Promise<void> {
    if (pollOpen) {
      return;
    }
    pollOpen = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), POLL_TIMEOUT_MS);
    let outcome: AnswerKind = "failed";
    let read: StateBody | null = null;
    try {
      const response = await fetch(STATE_PATH, {
        cache: "no-store",
        credentials: "same-origin",
        redirect: "manual",
        signal: controller.signal,
      });
      outcome = answerKind(response);
      if (outcome === "body") {
        // Read with Response.prototype.json and acted on in the same task (page-hooks.md).
        read = readBody(await response.json());
      }
    } catch {
      outcome = "failed";
    }
    clearTimeout(timer);
    pollOpen = false;
    firstPollEnded = true;
    const result = pollResult(outcome, read);
    if (result.kind === "good") {
      good(result.body);
    } else if (result.kind === "failed") {
      failed();
    } else {
      const after = afterRefusal(result.kind, reload(result.kind));
      if (after === "signin") {
        signIn = true;
        showHealth();
      } else if (after === "failed") {
        failed();
      }
    }
    maybeReveal();
  }

  // ---- the reveal ----

  function maybeReveal(): void {
    if (readyToReveal({ domReady, fontReady, firstPollEnded })) {
      reveal();
    }
  }

  /** UX-247, UX-105: shown once the DOM, the first poll and the font are ready, 3 s at most, two frames later. */
  function reveal(): void {
    if (revealing) {
      return;
    }
    revealing = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove("loading");
        if (root.classList.length === 0) {
          root.removeAttribute("class");
        }
        revealed = true;
      });
    });
  }

  const page: PageApi = {
    device,
    reducedMotion,
    hidden: () => document.hidden,
    now: boardNow,
    board: () => body,
    health: () => shown.health,
    inView: () => entries[restAt()]?.key ?? OVERVIEW,
    go,
    redraw: drawStrip,
    onGoodPoll: (listener) => subscribe(goodPollListeners, listener),
    onHealth: (listener) => subscribe(healthListeners, listener),
    onGesture: (listener) => subscribe(gestureListeners, listener),
    onVisible: (listener) => subscribe(visibleListeners, listener),
    onDraw: (hooks) => subscribe(drawHooks, hooks),
    onWarn: (listener) => subscribe(warnListeners, listener),
  };

  function start(given: Parts): void {
    parts = given;
    render(<StatusLine Bell={given.alerts.Bell} home={home} />, header);
    drawStrip();

    for (const type of ["touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(
        type,
        (event) => {
          for (const listener of gestureListeners) {
            listener(event);
          }
        },
        { capture: true },
      );
    }
    pages.addEventListener("touchstart", () => {
      finger = true;
    });
    for (const type of ["touchend", "touchcancel"]) {
      pages.addEventListener(type, () => {
        finger = false;
      });
    }
    const atRest = (event: Event): void => {
      if (restAt() !== lit) {
        drawDots();
      }
      const type = event.type === "scrollend" ? "scrollend" : "scroll";
      if (glideDone !== null && glideEnded(pages.scrollLeft, glideTarget, type)) {
        const done = glideDone;
        glideDone = null;
        done();
      }
    };
    pages.addEventListener("scroll", atRest, { passive: true });
    pages.addEventListener("scrollend", atRest);
    window.addEventListener("keydown", (event) => {
      const by = arrowStep(event.key);
      if (by !== 0) {
        step(by);
      }
    });
    warn.addEventListener("click", () => {
      if (shown.health === "signin") {
        location.reload();
      }
    });
    document.addEventListener("visibilitychange", () => {
      const visible = !document.hidden;
      if (visible) {
        void poll();
      }
      for (const listener of visibleListeners) {
        listener(visible);
      }
    });
    if (device === "tablet") {
      const refit = (): void => fitTablet(meta);
      window.addEventListener("resize", refit);
      matchMedia("(orientation: landscape)").addEventListener("change", refit);
    }

    if (!domReady) {
      document.addEventListener("DOMContentLoaded", () => {
        domReady = true;
        maybeReveal();
      });
    }
    document.fonts
      .load('800 16px "Inter"')
      .then(() => document.fonts.ready)
      .then(
        () => {
          fontReady = document.fonts.status === "loaded";
          maybeReveal();
        },
        () => undefined,
      );
    setTimeout(reveal, REVEAL_CAP_MS);
    setInterval(showHealth, TICK_MS);
    setInterval(() => void poll(), POLL_MS);
    void poll();
  }

  return { page, start };
}

