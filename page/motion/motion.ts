// The overview's motion (docs/design.md, section 2.15): it reads where everything is painted before a drawing, works
// out the moves with plan.ts, and starts each with element.animate() in the task of the render() that drew the new
// places. It knows the overview only through OverviewDom, and nothing of what a Card shows.
import type { Ghost, MotionGate, OverviewDom, OverviewFrame, OverviewMotion } from "./api.ts";
import {
  type Exit,
  geometryChanged,
  itemsChanged,
  type Keyframe as Frame,
  type Move,
  PHASE_MS,
  type Painted,
  planArea,
  planDraw,
  planRefit,
  type Resting,
  STILL_PX,
} from "./plan.ts";

/** A copy of something that leaves, and its exit once it has one. */
interface Leaving {
  readonly ghost: Ghost;
  exit: Animation | null;
}

/** The slots' change that a draw found, held until the warning line's hook says whether to glide or land. */
interface Refit {
  readonly next: OverviewFrame;
  readonly painted: ReadonlyMap<string, Painted>;
}

function num(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function titleOf(card: Element): HTMLElement | null {
  return card.querySelector<HTMLElement>(".nm > b");
}

function fontOf(card: Element): number {
  const title = titleOf(card);
  return title === null ? 0 : num(getComputedStyle(title).fontSize);
}

function paintedOf(element: Element, box: DOMRect): Painted {
  const rect = element.getBoundingClientRect();
  return { top: rect.top - box.top, left: rect.left - box.left, height: rect.height, font: fontOf(element) };
}

/** The plan's keyframes as the browser takes them. */
function keyframes(frames: readonly Frame[]): Keyframe[] {
  return frames.map((frame) => ({ ...frame }));
}

function viewOf(): string {
  return `${String(window.innerWidth)}x${String(window.innerHeight)}`;
}

function closed(gate: MotionGate): boolean {
  return gate.firstRender || gate.reduced || gate.hidden || !gate.onOverview;
}

/** The overview's display: the section that holds its cards. */
function overviewSection(dom: OverviewDom): HTMLElement | null {
  const inner = dom.cards ?? dom.doneBar;
  const section = inner?.closest("section") ?? dom.pages.firstElementChild;
  return section instanceof HTMLElement ? section : null;
}

export function createOverviewMotion(): OverviewMotion {
  /** Every animation this part started, and which kind of move it is. */
  const mine = new WeakMap<Animation, Move["role"]>();
  /** The copies of what leaves, by key, in the order they left. */
  const leaving = new Map<string, Leaving>();
  /** The glide of the card area around the warning line, while it runs. */
  let area: Animation[] = [];
  /** The viewport's size as that glide started: a turn of the screen changes it. */
  let areaView = "";
  let dom: OverviewDom | null = null;
  /** The frame last played: what is on screen, or on its way there. */
  let shown: OverviewFrame | null = null;
  /** Where each Card of `shown` was painted at the last measure, and the GO CODE REVIEW line's bar. */
  let painted = new Map<string, Painted>();
  let bar: { readonly top: number; readonly height: number } | null = null;
  let refit: Refit | null = null;
  let redrawing = false;
  /** The overview's scroll as the viewer last left it, read from its scroll events. */
  const scrolls = new WeakMap<HTMLElement, number>();

  /** Draws the overview again soon, once, as the task that asked ends. */
  function redraw(): void {
    if (redrawing) {
      return;
    }
    redrawing = true;
    queueMicrotask(() => {
      redrawing = false;
      dom?.redraw();
    });
  }

  function own(element: Element | null): Animation[] {
    if (element === null) {
      return [];
    }
    return element.getAnimations({ subtree: true }).filter((anim) => mine.has(anim));
  }

  /** Ends every move of the Cards and the GO CODE REVIEW line, but the exits and the area's glide: they land. */
  function landCards(): void {
    const mid = [...own(dom?.cards ?? null), ...own(dom?.doneBar ?? null)];
    for (const anim of mid) {
      if (mine.get(anim) !== "exit" && !area.includes(anim)) {
        anim.cancel();
      }
    }
  }

  function gliding(): boolean {
    return area.some((anim) => anim.playState !== "finished" && anim.playState !== "idle");
  }

  function landArea(): void {
    for (const anim of area) {
      anim.cancel();
    }
    area = [];
  }

  /** Nothing moves (UX-190, UX-235, UX-251): every move ends, and every copy is taken out. */
  function still(): void {
    landCards();
    landArea();
    if (leaving.size > 0) {
      for (const entry of leaving.values()) {
        entry.exit?.cancel();
      }
      leaving.clear();
      redraw();
    }
  }

  function start(element: Element, move: Move): Animation {
    const anim = element.animate(keyframes(move.keyframes), { ...move.timing });
    mine.set(anim, move.role);
    return anim;
  }

  /** Starts each move on its element; a copy whose exit ends is taken out by drawing again without it. */
  function apply(moves: readonly Move[]): void {
    const at = dom;
    if (at === null) {
      return;
    }
    for (const move of moves) {
      let element: Element | null = null;
      if (move.on === "card") {
        element = at.card(move.key);
      } else if (move.on === "title") {
        const card = at.card(move.key);
        element = card === null ? null : titleOf(card);
      } else if (move.on === "bar") {
        element = at.doneBar;
      } else {
        element = at.ghost(move.key);
      }
      const entry = move.role === "exit" ? leaving.get(move.key) : undefined;
      if (element === null) {
        if (entry !== undefined) {
          leaving.delete(move.key);
          redraw();
        }
        continue;
      }
      const anim = start(element, move);
      if (entry !== undefined) {
        entry.exit = anim;
        const done = (): void => {
          if (leaving.get(move.key)?.exit === anim) {
            leaving.delete(move.key);
            redraw();
          }
        };
        anim.addEventListener("finish", done);
        anim.addEventListener("cancel", done);
      }
    }
  }

  /** A poll's motion: every exit, then one glide, then every arrival (UX-177 to UX-181, UX-250). */
  function draw(prev: OverviewFrame, next: OverviewFrame, at: OverviewDom): void {
    landCards();
    const box = at.cards?.getBoundingClientRect() ?? null;
    const before = new Set(prev.model.items.map((item) => item.key));
    const restFont = new Map<string, number>();
    const arrivalWidth = new Map<string, number>();
    for (const item of next.model.items) {
      const card = at.card(item.key);
      if (card !== null) {
        restFont.set(item.key, fontOf(card));
        if (!before.has(item.key)) {
          arrivalWidth.set(item.key, card.getBoundingClientRect().width);
        }
      }
    }
    const exits: Exit[] = [];
    for (const [key, entry] of leaving) {
      if (entry.exit !== null) {
        continue;
      }
      const copy = at.ghost(key);
      if (copy === null) {
        continue;
      }
      const rect = copy.getBoundingClientRect();
      const { item } = entry.ghost;
      const kind = item === "donebar" ? "donebar" : item.kind;
      exits.push({
        key,
        kind,
        top: kind === "donebar" || box === null ? rect.top : rect.top - box.top,
        left: rect.left,
        width: rect.width,
        // As it was painted, not as its copy is drawn: the copy's height is written to a thousandth of a px.
        height: entry.ghost.height,
      });
    }
    const arrives = prev.model.done.count === 0 && next.model.done.count > 0 ? at.doneBar : null;
    const moves = planDraw({
      prev,
      next,
      painted,
      restFont,
      exits,
      arrivalWidth,
      barArrives: arrives === null ? null : arrives.getBoundingClientRect().height,
    });
    apply(moves);
  }

  /** The cards glide to slots of a new size from where they are painted, with the card area's top (UX-235). */
  function glideCards(change: Refit, at: OverviewDom): void {
    const items = change.next.model.items;
    const waits = items.map((item) => {
      const anim = own(at.card(item.key)).find((candidate) => mine.get(candidate) === "arrival");
      const delay = (anim?.effect as KeyframeEffect | null | undefined)?.getTiming().delay ?? 0;
      const time = anim?.currentTime;
      if (anim === undefined || typeof time !== "number" || time >= delay) {
        return null;
      }
      return { remaining: delay - time, keyboard: item.kind === "keyboard" };
    });
    landCards();
    const cards: Resting[] = items.map((item, index) => {
      const card = at.card(item.key);
      return {
        key: item.key,
        painted: change.painted.get(item.key) ?? {
          top: change.next.geometry.top(index),
          left: 0,
          height: change.next.geometry.slot,
          font: 0,
        },
        waits: waits[index] ?? null,
        restFont: card === null ? 0 : fontOf(card),
      };
    });
    apply(planRefit(cards, change.next.geometry));
  }

  /** The card area's top edge glides from where it is painted to where the warning line now puts it (UX-235). */
  function glideArea(by: number, at: OverviewDom): void {
    const { pages, warn } = at;
    const section = overviewSection(at);
    const painted = num(getComputedStyle(pages).marginTop);
    landArea();
    const from = painted - num(getComputedStyle(pages).marginTop) - by;
    if (Math.abs(from) <= STILL_PX || section === null) {
      return;
    }
    const plan = planArea(
      from,
      num(getComputedStyle(section).paddingBottom),
      num(getComputedStyle(warn).marginBottom),
      warn.textContent !== "",
    );
    const timing: KeyframeAnimationOptions = { duration: PHASE_MS, easing: "ease-in-out", delay: 0 };
    const started = [pages.animate(keyframes(plan.pages), timing)];
    const inner = (at.cards ?? at.doneBar)?.parentElement ?? null;
    if (plan.section !== null) {
      started.push(section.animate(keyframes(plan.section), timing));
    }
    if (plan.inner !== null && inner !== null) {
      started.push(inner.animate(keyframes(plan.inner), timing));
    }
    const line = at.doneBar;
    if (line !== null) {
      started.push(line.animate(keyframes(plan.bar), timing));
    }
    if (plan.warn !== null) {
      started.push(warn.animate(keyframes(plan.warn), timing));
    }
    for (const anim of started) {
      mine.set(anim, "glide");
    }
    area = started;
    areaView = viewOf();
    // The line's change may have moved the scroll to fit the area for a moment: it keeps where the viewer left it.
    const scroll = scrolls.get(section);
    if (scroll !== undefined && section.scrollTop !== scroll) {
      section.scrollTop = scroll;
    }
  }

  function watchScroll(at: OverviewDom): void {
    const section = overviewSection(at);
    if (section === null || scrolls.has(section)) {
      return;
    }
    scrolls.set(section, section.scrollTop);
    section.addEventListener(
      "scroll",
      () => {
        scrolls.set(section, section.scrollTop);
      },
      { passive: true },
    );
  }

  return {
    leaving(prev, next) {
      if (prev === null) {
        return [];
      }
      const now = new Set(next.model.items.map((item) => item.key));
      for (const [key, entry] of leaving) {
        const back = key === "donebar" ? next.model.done.count > 0 : now.has(key);
        if (back) {
          // It came back while its copy was leaving: it takes its element back.
          leaving.delete(key);
          entry.exit?.cancel();
        }
      }
      prev.model.items.forEach((item, index) => {
        if (now.has(item.key) || leaving.has(item.key)) {
          return;
        }
        const place = painted.get(item.key);
        leaving.set(item.key, {
          ghost: {
            key: item.key,
            item,
            top: place?.top ?? prev.geometry.top(index),
            height: place?.height ?? prev.geometry.slot,
          },
          exit: null,
        });
      });
      if (prev.model.done.count > 0 && next.model.done.count === 0 && bar !== null && !leaving.has("donebar")) {
        leaving.set("donebar", { ghost: { key: "donebar", item: "donebar", ...bar }, exit: null });
      }
      return [...leaving.values()].map((entry) => entry.ghost);
    },

    measure(at) {
      dom = at;
      painted = new Map();
      const box = at.cards?.getBoundingClientRect() ?? null;
      if (shown !== null && box !== null) {
        for (const item of shown.model.items) {
          const card = at.card(item.key);
          if (card !== null) {
            painted.set(item.key, paintedOf(card, box));
          }
        }
      }
      bar = null;
      const line = at.doneBar;
      const holder = line?.parentElement ?? null;
      if (line !== null && holder !== null) {
        const rect = line.getBoundingClientRect();
        bar = { top: rect.top - holder.getBoundingClientRect().top, height: rect.height };
      }
      watchScroll(at);
    },

    play(prev, next, at, gate) {
      dom = at;
      shown = next;
      if (closed(gate)) {
        refit = null;
        still();
        return;
      }
      if (prev === null) {
        return;
      }
      if (itemsChanged(prev, next)) {
        refit = null;
        draw(prev, next, at);
        return;
      }
      if (geometryChanged(prev.geometry, next.geometry)) {
        // The slots changed size alone. In the warning line's hook, which comes in this task, they glide; otherwise
        // the screen turned, and they land at once (UX-235).
        const change: Refit = { next, painted };
        refit = change;
        queueMicrotask(() => {
          if (refit === change) {
            refit = null;
            if (gliding() && viewOf() === areaView) {
              // The card area's own glide resized it, and the cards already glide to their slots: they go on.
              return;
            }
            landCards();
            if (gliding()) {
              // Mid-glide, the slots were measured in a card area still on its way: measure them again at rest.
              landArea();
              redraw();
            }
          }
        });
      }
    },

    warn(before, after, at, gate) {
      dom = at;
      const change = refit;
      refit = null;
      if (closed(gate)) {
        landCards();
        landArea();
        return;
      }
      if (change !== null) {
        glideCards(change, at);
      }
      if (Math.abs(after - before) > STILL_PX) {
        glideArea(after - before, at);
      }
    },
  };
}
