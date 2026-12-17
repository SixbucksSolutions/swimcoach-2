// The page's frame: the reveal, the poll, the health box, the Status line, the strip of displays and its dots, the
// device and its scale, and the breath (docs/design.md, section 2.10). It reaches every other page part only through
// their faces, which page/main.tsx hands it.
//
// A poll is drawn with Preact's synchronous render(), from the poll's own code, and every part reads places around
// it through onDraw and onWarn (docs/proofs/preact.md, rule 4).
import { type ComponentType, type JSX, render } from "preact";
import type { StateBody } from "../../shared/contract.ts";
import { STATE_PATH } from "../../shared/contract.ts";
import type { Alerts } from "../alerts/api.ts";
import type { Departures, DisplayEntry } from "../departed/api.ts";
import type { OverviewMotion } from "../motion/api.ts";
import type { OverviewProps } from "../overview/api.ts";
import type { ProjectProps } from "../project/api.ts";
import { answerKind, readBody } from "./answer.ts";
import type { Device, DisplayKey, DrawHooks, Health, PageApi, Unsubscribe } from "./api.ts";
import { BREATH_CLASS, OVERVIEW } from "./api.ts";
import { type HealthView, healthView, healthWord } from "./health.ts";
import { claimReload, type ReloadReason } from "./reloads.ts";
import { dotViews, heldIndex, sectionClass } from "./strip.ts";

/** The parts the frame draws, from their faces. */
export interface Parts {
  readonly alerts: Alerts;
  readonly departures: Departures;
  readonly motion: OverviewMotion;
  readonly Overview: ComponentType<OverviewProps>;
  readonly ProjectDisplay: ComponentType<ProjectProps>;
}

export interface Frame {
  readonly page: PageApi;
  /** Draws the Status line and the strip, and starts the poll. Called once, before DOMContentLoaded. */
  start(parts: Parts): void;
}

/** The poll's interval (UX-232). */
const POLL_MS = 5000;
/** A poll still open after this is given up and aborted (UX-232). */
const POLL_TIMEOUT_MS = 8000;
/** The page shows itself after this at most, whatever it still waits for (UX-247). */
const REVEAL_CAP_MS = 3000;
/** The once-a-second look at the health box (UX-247, UX-257). */
const TICK_MS = 1000;
/** A poll's draw held back by a finger on the displays tries again this often (UX-256). */
const DRAW_RETRY_MS = 300;
/** A breath's cycle (UX-211). */
const CYCLE_MS = 2000;
/** The health box's fades (UX-274). */
const FADE_MS = 300;
const MS_PER_SECOND = 1000;

/** The iPad's scale over the phone's design (UX-220), and the screen side that makes a tablet (UX-216). */
const TABLET_SCALE = 1.09;
const TABLET_MIN_SIDE = 760;
const PHONE_VIEWPORT = "width=device-width, initial-scale=1, viewport-fit=cover";

const OUT: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
const IN: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const CLEAR: Keyframe = { opacity: 1, filter: "grayscale(0)" };
const GRAY: Keyframe = { opacity: 0.4, filter: "grayscale(1)" };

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

/** UX-216: a coarse pointer and a screen whose shorter side is 760 CSS px or more is a tablet. */
function detectDevice(): Device {
  const shorter = Math.min(screen.width, screen.height);
  if (matchMedia("(pointer: coarse)").matches && shorter >= TABLET_MIN_SIDE) {
    return "tablet";
  }
  if (matchMedia("(pointer: fine)").matches) {
    return "laptop";
  }
  return "phone";
}

/**
 * UX-220, UX-221: the tablet lays out at the screen's shorter side over 1.09, rounded, and is shown at that side over
 * the width. Turned sideways it keeps the scale, and lays out as wide as the longer side allows.
 */
function fitTablet(meta: HTMLMetaElement): void {
  const shorter = Math.min(screen.width, screen.height);
  const longer = Math.max(screen.width, screen.height);
  const width = Math.round(shorter / TABLET_SCALE);
  const scale = shorter / width;
  const across = matchMedia("(orientation: landscape)").matches ? longer : shorter;
  const content = `width=${String(Math.round(across / scale))}, initial-scale=${scale.toFixed(6)}, viewport-fit=cover`;
  if (meta.content !== content) {
    meta.content = content;
  }
}

/** A breath: the CSS animation of 2000 ms by 40 on an element, if it has one. */
function breathOf(target: Element): Animation | undefined {
  return target.getAnimations().find((animation) => {
    const timing = animation.effect?.getComputedTiming();
    return animation instanceof CSSAnimation && timing?.duration === CYCLE_MS;
  });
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

function StatusLine(props: { readonly Bell: Alerts["Bell"]; readonly home: () => void }): JSX.Element {
  const { Bell, home } = props;
  return (
    <>
      <h1>
        <span id="brand" onClick={home} />
        <span class="word" onClick={home}>
          swim<span>coach</span>
        </span>
      </h1>
      <div id="health" class="waiting">
        <i />
        <b>{healthWord("waiting")}</b>
        <span />
      </div>
      <Bell />
    </>
  );
}

interface StripProps {
  readonly parts: Parts;
  readonly page: PageApi;
  readonly entries: readonly DisplayEntry[];
  readonly body: StateBody | null;
}

function Strip(props: StripProps): JSX.Element {
  const { parts, page, entries, body } = props;
  const { Overview, ProjectDisplay, departures, motion } = parts;
  return (
    <>
      {entries.map((entry) => (
        <section key={entry.key} class={sectionClass(entry)}>
          {entry.milestone === null ? (
            body !== null && <Overview page={page} body={body} motion={motion} />
          ) : (
            <>
              <departures.Notice entry={entry} />
              {body !== null && (
                <ProjectDisplay page={page} milestone={entry.milestone} thresholds={body.thresholds} />
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}

interface DotsProps {
  readonly entries: readonly DisplayEntry[];
  readonly lit: number;
  readonly tap: (key: DisplayKey) => void;
}

function Dots(props: DotsProps): JSX.Element {
  const { entries, lit, tap } = props;
  return (
    <>
      {dotViews(entries, lit).map((dot) => (
        <button key={dot.key} type="button" class={dot.className} aria-label={dot.label} onClick={() => tap(dot.key)}>
          <i />
        </button>
      ))}
    </>
  );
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
  let entries: readonly DisplayEntry[] = [{ key: OVERVIEW, milestone: null, departed: false }];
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
  function restIndex(): number {
    const across = width();
    if (across <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(entries.length - 1, Math.round(pages.scrollLeft / across)));
  }

  function boardNow(): number {
    if (body === null) {
      return Date.now() / MS_PER_SECOND;
    }
    return body.now + (Date.now() - readAtMs) / MS_PER_SECOND;
  }

  // ---- the strip ----

  function drawDots(): void {
    lit = restIndex();
    render(<Dots entries={entries} lit={lit} tap={(key) => void page.go(key)} />, dots);
  }

  function drawStrip(): void {
    if (parts === null) {
      return;
    }
    const viewing = entries[restIndex()]?.key ?? OVERVIEW;
    const before = entries;
    if (body !== null) {
      entries = parts.departures.next(entries, body, viewing);
    }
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
      heldPoll = heldPoll === true || first;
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
    if (pages.scrollLeft === left) {
      return Promise.resolve();
    }
    const arrived = new Promise<void>((resolve) => {
      glideDone = resolve;
    });
    pages.scrollTo({ left, behavior: reducedMotion() ? "auto" : "smooth" });
    return arrived;
  }

  function step(by: number): void {
    const index = restIndex() + by;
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
      dot.startTime = now - ((((now - start) % CYCLE_MS) + CYCLE_MS) % CYCLE_MS);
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
    if (view.health === shown.health) {
      writeWarn(view.warn);
      pages.classList.toggle("gray", view.gray);
      return;
    }
    if (!revealed || reducedMotion() || document.hidden) {
      write(view);
      return;
    }
    fading = true;
    const timing: KeyframeAnimationOptions = { duration: FADE_MS, easing: "ease-in", delay: 0 };
    const out = element("#health").animate(OUT, timing);
    if (shown.warn !== "") {
      warn.animate(OUT, timing);
    }
    out.addEventListener("finish", () => {
      fading = false;
      const before = shown;
      const newest = currentView();
      write(newest);
      const fadeIn: KeyframeAnimationOptions = { duration: FADE_MS, easing: "ease-out", delay: 0 };
      element("#health").animate(IN, fadeIn);
      if (newest.warn !== "") {
        warn.animate(IN, fadeIn);
      }
      if (before.gray !== newest.gray) {
        pages.animate(newest.gray ? [CLEAR, GRAY] : [GRAY, CLEAR], fadeIn);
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
    let outcome: "body" | "signin" | "retired" | "failed" = "failed";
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
        outcome = read === null ? "failed" : "body";
      }
    } catch {
      outcome = "failed";
    }
    clearTimeout(timer);
    pollOpen = false;
    firstPollEnded = true;
    if (outcome === "body" && read !== null) {
      good(read);
    } else if (outcome === "signin") {
      if (!reload("signin")) {
        signIn = true;
        showHealth();
      }
    } else if (outcome === "retired") {
      if (!reload("retired")) {
        failed();
      }
    } else {
      failed();
    }
    maybeReveal();
  }

  // ---- the reveal ----

  function maybeReveal(): void {
    if (domReady && fontReady && firstPollEnded) {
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
    inView: () => entries[restIndex()]?.key ?? OVERVIEW,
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
    const atRest = (): void => {
      if (restIndex() !== lit) {
        drawDots();
      }
      if (glideDone !== null && pages.scrollLeft % Math.max(width(), 1) === 0) {
        const done = glideDone;
        glideDone = null;
        done();
      }
    };
    pages.addEventListener("scroll", atRest, { passive: true });
    pages.addEventListener("scrollend", atRest);
    window.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight") {
        step(1);
      } else if (event.key === "ArrowLeft") {
        step(-1);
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

