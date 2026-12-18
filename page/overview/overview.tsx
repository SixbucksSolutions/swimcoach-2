// The overview at rest: the slots, the Cards, GO TO KEYBOARD and the GO CODE REVIEW line (docs/design.md, section
// 2.11). It joins the frame to the motion: installed once, before the first poll, it registers one onDraw and one
// onWarn, in which it hands the motion its own OverviewDom. Places are read only there, and in the draw itself, never
// through component state, hooks or a layout effect (docs/proofs/preact.md, rule 4).
//
// A render writes nothing outside itself: it computes what it draws, and one layout effect, which reads no place and
// draws nothing, makes that the overview's own once Preact has put it on screen. Preact runs it inside the frame's
// synchronous render(), so it is done before the draw's `after`. So what the motion reads is always what is on screen: a
// render run twice commits what was drawn last, and one that is never put on screen commits nothing.
import type { JSX } from "preact";
import { useLayoutEffect } from "preact/hooks";
import type { DisplayKey, PageApi } from "../frame/api.ts";
import { BREATH_CLASS, OVERVIEW } from "../frame/api.ts";
import { Hand } from "../kit/hand.tsx";
import type { Ghost, MotionGate, OverviewDom, OverviewFrame, OverviewMotion } from "../motion/api.ts";
import type { OverviewModel, OverviewPart, OverviewProps, OverviewStrip, SlotGeometry, SlotItem } from "./api.ts";
import {
  blurbOf,
  DONE_ROOM,
  doneLine,
  emptyWords,
  figureOf,
  namesOf,
  overviewModel,
  rtrSize,
  slotGeometry,
  titleOf,
} from "./model.ts";

/** The Title line's size in a full and a half slot, and the least a long name shrinks to (UX-068). */
const TITLE_FULL = 24;
const TITLE_HALF = 20;
const TITLE_MIN = 14;
/** How finely a long name's size is chosen, in px. */
const TITLE_STEP = 0.1;
/** The most steps a name is shrunk by after its first guess, should the guess leave it a hair too wide. */
const TITLE_TRIES = 20;
/** An RTR size that differs by less than this, in px, is its size at rest. */
const SAME_FIGURE_PX = 0.01;
const GTK = "GO TO KEYBOARD";
/** A Card's Title line, within the Card. */
const TITLE = ".nm > b";

/** Writes an inline font size on a Title line only when it changes, so that a steady poll touches no node. */
function setTitleSize(title: HTMLElement, size: number | null): void {
  const value = size === null ? "" : `${String(size)}px`;
  if (title.style.fontSize === value) {
    return;
  }
  if (value === "") {
    title.style.removeProperty("font-size");
    if (title.getAttribute("style") === "") {
      title.removeAttribute("style");
    }
  } else {
    title.style.fontSize = value;
  }
}

/**
 * How much wider a Title line is at rest than now, in px. The RTR follows its Card's height as the Card glides, so a
 * Title fitted mid-glide is fitted for the room it has at rest: the RTR's box is all in em, so it scales with its size.
 */
function roomToCome(title: HTMLElement, slot: number): number {
  const figure = title.closest(".pc")?.querySelector<HTMLElement>(".rt") ?? null;
  if (figure === null) {
    return 0;
  }
  const now = Number.parseFloat(getComputedStyle(figure).fontSize);
  const rest = rtrSize(slot);
  if (!(now > 0) || Math.abs(now - rest) < SAME_FIGURE_PX) {
    return 0;
  }
  const width = figure.getBoundingClientRect().width;
  return width - (width * rest) / now;
}

/** UX-068: a name too long for its column shrinks, down to 14 px, then ends in the ellipsis. */
function fitTitle(title: HTMLElement, base: number, slot: number): void {
  const extra = roomToCome(title, slot);
  // At rest, the room is the Title line's own; mid-glide, the room it will have once the Card is at rest.
  const roomOf = (): number =>
    extra === 0 ? title.clientWidth : Math.round(title.getBoundingClientRect().width + extra);
  // The first guess takes the room at rest to the fraction of a px, as 1.0's does (docs/proofs/look.md).
  const room = extra === 0 ? title.getBoundingClientRect().width : roomOf();
  if (room <= 0) {
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(title);
  const width = range.getBoundingClientRect().width;
  const current = Number.parseFloat(getComputedStyle(title).fontSize);
  if (width <= 0 || current <= 0) {
    return;
  }
  const atBase = (width * base) / current;
  if (atBase <= room) {
    setTitleSize(title, null);
    return;
  }
  let size = Math.max(TITLE_MIN, Math.floor(((base * room) / atBase) / TITLE_STEP) * TITLE_STEP);
  size = Math.round(size / TITLE_STEP) * TITLE_STEP;
  setTitleSize(title, size);
  for (let step = 0; step < TITLE_TRIES && size > TITLE_MIN && title.scrollWidth > roomOf(); step += 1) {
    size = Math.max(TITLE_MIN, Math.round((size - TITLE_STEP) / TITLE_STEP) * TITLE_STEP);
    setTitleSize(title, size);
  }
}

/** A length in px, to a millionth: a length WebKit lays out, a multiple of 1/64 px, stays whole. */
function px(value: number): string {
  return `${String(Math.round(value * 1_000_000) / 1_000_000)}px`;
}

interface SlotProps {
  readonly item: SlotItem;
  readonly now: number;
  readonly ghost: Ghost | null;
  /** For a copy: whether the slots it left were half ones. */
  readonly half: boolean;
  readonly go: (key: DisplayKey) => void;
}

/** One Card, GO TO KEYBOARD included, or a copy of one that leaves, drawn whole as the item it was. */
function Slot(props: SlotProps): JSX.Element {
  const { item, now, ghost, half, go } = props;
  // A copy keeps the slots it left: their height, and whether they were half ones, whatever the slots are now.
  const style =
    ghost === null
      ? undefined
      : `position: absolute; left: 0; right: 0; top: ${px(ghost.top)}; height: ${px(ghost.height)}; --slot: ${px(ghost.height)}`;
  const extra = ghost === null ? "" : half ? " ghost half" : " ghost";
  if (item.kind === "keyboard") {
    const first = item.first;
    return (
      <div class={`pc is-red kbd ${BREATH_CLASS}${extra}`} style={style} onClick={() => go(first)}>
        <div class="nm">
          <b>{GTK}</b>
          <span>{namesOf(item.names)}</span>
        </div>
      </div>
    );
  }
  const { milestone, key } = item;
  const blurb = blurbOf(milestone, now);
  const figure = figureOf(milestone);
  return (
    <div class={`pc is-${milestone.color}${extra}`} style={style} onClick={() => go(key)}>
      <div class="nm">
        <b>{titleOf(milestone)}</b>
        {blurb !== null && <span>{blurb}</span>}
      </div>
      {figure !== null && (
        <div class="rt">
          {figure.rtr.slice(0, -1)}
          <span class={figure.bin === null ? "pivot" : `pivot to-${figure.bin}`}>
            {figure.rtr.slice(-1)}
            {figure.bin !== null && <Hand bin={figure.bin} />}
          </span>
        </div>
      )}
    </div>
  );
}

/** The items and the copies of what leaves, in one keyed array, each copy at its old place (preact.md, rule 1). */
function withGhosts(
  items: readonly SlotItem[],
  ghosts: readonly Ghost[],
  prev: OverviewFrame | null,
): { readonly item: SlotItem; readonly ghost: Ghost | null }[] {
  const out: { item: SlotItem; ghost: Ghost | null }[] = items.map((item) => ({ item, ghost: null }));
  const old = prev?.model.items ?? [];
  const placed = ghosts
    .filter((ghost): ghost is Ghost & { readonly item: SlotItem } => ghost.item !== "donebar")
    .map((ghost) => ({ ghost, at: old.findIndex((item) => item.key === ghost.item.key) }))
    .sort((a, b) => a.at - b.at);
  for (const { ghost, at } of placed) {
    // GO TO KEYBOARD stays first, so that Preact never moves it (preact.md, rule 2).
    const floor = out[0]?.item.kind === "keyboard" && out[0].ghost === null ? 1 : 0;
    out.splice(Math.max(floor, Math.min(at < 0 ? out.length : at, out.length)), 0, { item: ghost.item, ghost });
  }
  return out;
}

function geometryStyle(geometry: SlotGeometry): string {
  return `--slot: ${px(geometry.slot)}`;
}

/** What the last render drew: its frame, the keys of the slot grid's children in their order, and which are copies. */
interface Drawn {
  readonly frame: OverviewFrame;
  readonly keys: readonly string[];
  readonly ghosts: ReadonlySet<string>;
}

export function installOverview(page: PageApi, motion: OverviewMotion, strip: OverviewStrip): OverviewPart {
  const { pages, warn } = strip;
  let drawn: Drawn | null = null;
  /** The frame the motion last played. */
  let played: OverviewFrame | null = null;
  /** The words GO CODE REVIEW last showed, which its copy keeps while it sinks (UX-180). */
  let line = "";
  /** Whether each copy's slots were half ones as it left, by key: it keeps their look while it leaves. */
  let halves: ReadonlyMap<string, boolean> = new Map();

  /** The overview's display: the first of the strip (page-hooks.md, "The displays"). */
  function section(): HTMLElement | null {
    const first = pages.firstElementChild;
    return first instanceof HTMLElement ? first : null;
  }

  function cards(): HTMLElement | null {
    return section()?.querySelector<HTMLElement>(".cards") ?? null;
  }

  /** The Card display area's height, less the GO CODE REVIEW line's room when there is one. */
  function area(model: OverviewModel): number {
    const display = section();
    let height = pages.clientHeight;
    let padding = 0;
    if (display !== null) {
      const style = getComputedStyle(display);
      height = display.clientHeight;
      padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
    }
    return height - padding - (model.done.count > 0 ? DONE_ROOM : 0);
  }

  function child(key: string, ghost: boolean): HTMLElement | null {
    const grid = cards();
    if (drawn === null || grid === null || drawn.ghosts.has(key) !== ghost) {
      return null;
    }
    const element = grid.children.item(drawn.keys.indexOf(key));
    return element instanceof HTMLElement ? element : null;
  }

  const dom: OverviewDom = {
    pages,
    warn,
    get section() {
      return section();
    },
    get cards() {
      return cards();
    },
    get doneBar() {
      return section()?.querySelector<HTMLElement>(".donebar:not(.ghost)") ?? null;
    },
    card: (key) => child(key, false),
    title: (key) => child(key, false)?.querySelector<HTMLElement>(TITLE) ?? null,
    ghost: (key) => {
      if (key === "donebar") {
        return section()?.querySelector<HTMLElement>(".donebar.ghost") ?? null;
      }
      return child(key, true);
    },
    redraw: () => {
      page.redraw();
    },
  };

  function gate(): MotionGate {
    return {
      firstRender: played === null,
      reduced: page.reducedMotion(),
      hidden: page.hidden(),
      onOverview: page.inView() === OVERVIEW,
    };
  }

  function fitTitles(): void {
    const display = section();
    if (drawn === null || display === null) {
      return;
    }
    const { geometry } = drawn.frame;
    const base = geometry.half ? TITLE_HALF : TITLE_FULL;
    for (const title of display.querySelectorAll<HTMLElement>(`.cards > .pc:not(.ghost) ${TITLE}`)) {
      fitTitle(title, base, geometry.slot);
    }
  }

  /**
   * The Card display area changed size, as the warning line came or went or the screen turned: refit the slots. Any
   * change of slot redraws, however small: the last refit of a glide is the slot at rest, and one skipped there would
   * leave the slots resting a few thousandths of a px off, by the processor's timing (localswim #0150). The area is the
   * section's own height and padding, which the slots do not set, so a redraw changes no later refit's slot.
   */
  function refit(): void {
    const body = page.board();
    if (body === null || drawn === null) {
      return;
    }
    const model = overviewModel(body);
    const geometry = slotGeometry(model, area(model), page.device);
    const was = drawn.frame.geometry;
    if (geometry.half !== was.half || geometry.slot !== was.slot) {
      page.redraw();
    } else {
      fitTitles();
    }
    refitAtRest();
  }

  /** The wait for the section's glide to end, while there is one: never more than one at a time. */
  let settling: Promise<void> | null = null;

  /**
   * While the section's padding glides, the ResizeObserver can fire for the last time before the glide ends: #pages's
   * laid-out size stops changing a frame or so before the padding reaches rest. So a refit during a glide waits for
   * the glide to end and refits once more (localswim #0150). It waits only on the section's own animations, not its
   * subtree's, so the Cards' breath, which runs on the Cards, is never among them; it also skips any that would run
   * forever. A refit that finds a wait already pending adds none. A cancelled glide rejects its finished promise; allSettled waits for that too, and the
   * refit after it does nothing if the overview has nothing drawn. At rest no glide runs, so this waits on nothing.
   */
  function refitAtRest(): void {
    const display = section();
    if (display === null || settling !== null) {
      return;
    }
    const gliding = display.getAnimations().filter((anim) => {
      const timing = anim.effect?.getComputedTiming();
      return anim.playState === "running" && timing !== undefined && timing.iterations !== Infinity;
    });
    if (gliding.length === 0) {
      return;
    }
    settling = Promise.allSettled(gliding.map((anim) => anim.finished)).then(() => {
      settling = null;
      refit();
    });
  }

  page.onDraw({
    before: () => {
      motion.measure(dom);
    },
    after: () => {
      if (drawn === null || drawn.frame === played) {
        return;
      }
      fitTitles();
      motion.play(played, drawn.frame, dom, gate());
      played = drawn.frame;
    },
  });
  page.onWarn((before, after) => {
    refit();
    motion.warn(before, after, dom, gate());
  });
  new ResizeObserver(() => {
    refit();
  }).observe(pages);
  // A name is fitted with the typeface it shows in: fit again once the font has come (UX-147).
  document.fonts.addEventListener("loadingdone", fitTitles);
  void document.fonts.ready.then(fitTitles);

  /** The children of the overview's section.page, drawn from the props' body. */
  function Overview(props: OverviewProps): JSX.Element {
    const { body } = props;
    const model = overviewModel(body);
    const geometry = slotGeometry(model, area(model), page.device);
    const frame: OverviewFrame = { model, geometry };
    const ghosts = motion.leaving(played, frame);
    const kept = new Map<string, boolean>();
    for (const ghost of ghosts) {
      kept.set(ghost.key, halves.get(ghost.key) ?? played?.geometry.half ?? geometry.half);
    }
    const slots = withGhosts(model.items, ghosts, played);
    const keys = slots.map((slot) => (slot.ghost === null ? slot.item.key : slot.ghost.key));
    const next: Drawn = {
      frame,
      keys,
      ghosts: new Set(slots.flatMap((slot) => (slot.ghost === null ? [] : [slot.ghost.key]))),
    };
    // A silent agent's age counts to the last good poll, as 1.0's does, not to the page's clock (docs/proofs/look.md).
    const now = body.now;
    const go = (key: DisplayKey): void => {
      void page.go(key);
    };
    const empty = emptyWords(model.empty);
    const doneGhost = ghosts.find((ghost) => ghost.item === "donebar");
    const first = model.done.first;
    const words = first === null ? line : doneLine(model.done.count);
    useLayoutEffect(() => {
      drawn = next;
      halves = kept;
      line = words;
    });
    return (
      <div class="ov">
        {slots.length > 0 && (
          <div class={geometry.half ? "cards half" : "cards"} style={geometryStyle(geometry)}>
            {slots.map((slot, index) => (
              <Slot
                key={keys[index]}
                item={slot.item}
                now={now}
                ghost={slot.ghost}
                half={slot.ghost !== null && kept.get(slot.ghost.key) === true}
                go={go}
              />
            ))}
          </div>
        )}
        {empty !== null && <div class="empty">{empty}</div>}
        {doneGhost !== undefined && (
          <div
            key="donebar-ghost"
            class="donebar ghost"
            style={`position: absolute; left: 0; right: 0; top: ${px(doneGhost.top)}; height: ${px(doneGhost.height)}`}
          >
            <button type="button" class="doneline">
              {words}
            </button>
          </div>
        )}
        {first !== null && (
          <div key="donebar" class="donebar">
            <button type="button" class="doneline" onClick={() => go(first)}>
              {doneLine(model.done.count)}
            </button>
          </div>
        )}
      </div>
    );
  }

  return { Overview };
}
