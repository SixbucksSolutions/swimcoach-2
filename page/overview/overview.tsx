// The overview at rest: the slots, the Cards, GO TO KEYBOARD and the GO CODE REVIEW line (docs/design.md, section
// 2.11). It joins the frame to the motion: one onDraw and one onWarn, in which it hands the motion its own
// OverviewDom. Places are read only there, and in the draw itself, never through component state, hooks or a layout
// effect (docs/proofs/preact.md, rule 4).
import type { ComponentType, JSX } from "preact";
import type { DisplayKey, PageApi } from "../frame/api.ts";
import { BREATH_CLASS, OVERVIEW } from "../frame/api.ts";
import { Hand } from "../kit/hand.tsx";
import type { Ghost, MotionGate, OverviewDom, OverviewFrame, OverviewMotion } from "../motion/api.ts";
import type { OverviewModel, OverviewProps, SlotGeometry, SlotItem } from "./api.ts";
import {
  blurbOf,
  DONE_ROOM,
  doneLine,
  emptyWords,
  figureOf,
  namesOf,
  overviewModel,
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
/** The RTR's least and greatest size, in px, as overview.css's `.rt` rule writes them. */
const FIGURE_MIN = 18;
const FIGURE_MAX = 52;
/** An RTR size that differs by less than this, in px, is its size at rest. */
const SAME_FIGURE_PX = 0.01;
/** A slot height that differs by less than this is the same slot. */
const SAME_SLOT_PX = 0.01;
const GTK = "GO TO KEYBOARD";

function byId(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(`index.html has no #${id}.`);
  }
  return found;
}

/** The overview's display: the first of the strip (page-hooks.md, "The displays"). */
function overviewSection(): HTMLElement | null {
  const first = byId("pages").firstElementChild;
  return first instanceof HTMLElement ? first : null;
}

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
 * The RTR's size at rest in a slot, as overview.css's `.rt` rule works it out from the Card's own height: half of it
 * less 16 px, over 1.3, between 18 and 52 px. WebKit lays the height out in 64ths of a px.
 */
function figureAtRest(slot: number): number {
  const height = Math.floor(slot * 64) / 64;
  return Math.min(FIGURE_MAX, Math.max(FIGURE_MIN, (height / 2 - 16) / 1.3));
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
  const rest = figureAtRest(slot);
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

/** One page's overview: what was drawn, what was played, and the hooks that join the frame to the motion. */
interface Controller {
  /** The frame the last render drew, and the keys of the slot grid's children in their order. */
  drawn: { readonly frame: OverviewFrame; readonly keys: readonly string[]; readonly ghosts: ReadonlySet<string> } | null;
  /** The frame the motion last played. */
  played: OverviewFrame | null;
  /** The words GO CODE REVIEW last showed, which its copy keeps while it sinks (UX-180). */
  line: string;
  /** Whether each copy's slots were half ones as it left, by key: it keeps their look while it leaves. */
  halves: Map<string, boolean>;
  area(model: OverviewModel): number;
}

const controllers = new WeakMap<PageApi, Controller>();

function controllerFor(page: PageApi, motion: OverviewMotion): Controller {
  const known = controllers.get(page);
  if (known !== undefined) {
    return known;
  }

  function area(model: OverviewModel): number {
    const section = overviewSection();
    let height = byId("pages").clientHeight;
    let padding = 0;
    if (section !== null) {
      const style = getComputedStyle(section);
      height = section.clientHeight;
      padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
    }
    return height - padding - (model.done.count > 0 ? DONE_ROOM : 0);
  }

  const controller: Controller = { drawn: null, played: null, line: "", halves: new Map(), area };

  function child(key: string, ghost: boolean): HTMLElement | null {
    const drawn = controller.drawn;
    const cards = overviewSection()?.querySelector(".cards");
    if (drawn === null || cards === null || cards === undefined || drawn.ghosts.has(key) !== ghost) {
      return null;
    }
    const element = cards.children.item(drawn.keys.indexOf(key));
    return element instanceof HTMLElement ? element : null;
  }

  const dom: OverviewDom = {
    get pages() {
      return byId("pages");
    },
    get warn() {
      return byId("warn");
    },
    get cards() {
      return overviewSection()?.querySelector<HTMLElement>(".cards") ?? null;
    },
    get doneBar() {
      return overviewSection()?.querySelector<HTMLElement>(".donebar:not(.ghost)") ?? null;
    },
    card: (key) => child(key, false),
    ghost: (key) => {
      if (key === "donebar") {
        return overviewSection()?.querySelector<HTMLElement>(".donebar.ghost") ?? null;
      }
      return child(key, true);
    },
    redraw: () => {
      page.redraw();
    },
  };

  function gate(): MotionGate {
    return {
      firstRender: controller.played === null,
      reduced: page.reducedMotion(),
      hidden: page.hidden(),
      onOverview: page.inView() === OVERVIEW,
    };
  }

  function fitTitles(): void {
    const drawn = controller.drawn;
    const section = overviewSection();
    if (drawn === null || section === null) {
      return;
    }
    const base = drawn.frame.geometry.half ? TITLE_HALF : TITLE_FULL;
    for (const title of section.querySelectorAll<HTMLElement>(".cards > .pc:not(.ghost) .nm > b")) {
      fitTitle(title, base, drawn.frame.geometry.slot);
    }
  }

  /** The Card display area changed size, as the warning line came or went or the screen turned: refit the slots. */
  function refit(): void {
    const body = page.board();
    const drawn = controller.drawn;
    if (body === null || drawn === null) {
      return;
    }
    const model = overviewModel(body);
    const geometry = slotGeometry(model, area(model), page.device);
    const was = drawn.frame.geometry;
    if (geometry.half !== was.half || Math.abs(geometry.slot - was.slot) > SAME_SLOT_PX) {
      page.redraw();
    } else {
      fitTitles();
    }
  }

  page.onDraw({
    before: () => {
      motion.measure(dom);
    },
    after: () => {
      const drawn = controller.drawn;
      if (drawn === null || drawn.frame === controller.played) {
        return;
      }
      fitTitles();
      motion.play(controller.played, drawn.frame, dom, gate());
      controller.played = drawn.frame;
    },
  });
  page.onWarn((before, after) => {
    refit();
    motion.warn(before, after, dom, gate());
  });
  new ResizeObserver(() => {
    refit();
  }).observe(byId("pages"));
  // A name is fitted with the typeface it shows in: fit again once the font has come (UX-147).
  document.fonts.addEventListener("loadingdone", fitTitles);
  void document.fonts.ready.then(fitTitles);

  controllers.set(page, controller);
  return controller;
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

/** The children of the overview's section.page. */
export const Overview: ComponentType<OverviewProps> = (props: OverviewProps) => {
  const { page, body, motion } = props;
  const controller = controllerFor(page, motion);
  const model = overviewModel(body);
  const geometry = slotGeometry(model, controller.area(model), page.device);
  const frame: OverviewFrame = { model, geometry };
  const ghosts = motion.leaving(controller.played, frame);
  const halves = new Map<string, boolean>();
  for (const ghost of ghosts) {
    halves.set(ghost.key, controller.halves.get(ghost.key) ?? controller.played?.geometry.half ?? geometry.half);
  }
  controller.halves = halves;
  const slots = withGhosts(model.items, ghosts, controller.played);
  const keys = slots.map((slot) => (slot.ghost === null ? slot.item.key : slot.ghost.key));
  controller.drawn = {
    frame,
    keys,
    ghosts: new Set(slots.flatMap((slot) => (slot.ghost === null ? [] : [slot.ghost.key]))),
  };
  const now = page.now();
  const go = (key: DisplayKey): void => {
    void page.go(key);
  };
  const empty = emptyWords(model.empty);
  const doneGhost = ghosts.find((ghost) => ghost.item === "donebar");
  const first = model.done.first;
  if (first !== null) {
    controller.line = doneLine(model.done.count);
  }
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
              half={slot.ghost !== null && halves.get(slot.ghost.key) === true}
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
            {controller.line}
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
};
