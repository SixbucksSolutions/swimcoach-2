# The look: 2.0's renders against 1.0's

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-18 by the T05-S02 dev lead (localswim #0139).** Every reference state, on both devices, rendered
> by 2.0's page and compared pixel by pixel with 1.0's renders in [`design/v1-reference/`](../../design/v1-reference/).
> Every difference's cause was found in 2.0's code. Those whose fix is look-only and small are fixed by #0139's pull
> request; the rest are explained below, with their size, for turn 6's fix cards.

## The answer

**55 of the 58 renders are now identical to 1.0's, byte for byte in their pixels, and 1,649 pixels differ in the
other three, from 1,598,215 in all 58 before.** No render was identical before. All three remaining differences are
behavior, not look ([What still differs](#what-still-differs)): before the first good poll 2.0 draws a dot 1.0 does
not, and after five minutes OFFLINE 2.0 counts a silent agent's age to a later time than 1.0.

## How the renders were made and compared

- **2.0's renders:** `npm run build`, then `dev/webkit-slot.sh node acceptance/ui/reference.ts --local dist/page --out
  <folder>`, on this repository's host, with WebKit 27.2, Playwright 1.65.1's build `webkit-2388`, on Linux: the
  build and the system 1.0's renders were made with
  ([`design/v1-reference/README.md`](../../design/v1-reference/README.md)).
- **The control:** 1.0's own page, started on the same host with its `tools/local-service` and rendered by the same
  command with `--config`, reproduced all 58 files of `design/v1-reference/` byte for byte. So a difference below is
  2.0's page, not the browser or the machine.
- **The comparison:** `node tools/look-diff/main.ts design/v1-reference <2.0's folder> [--pictures <folder>]`, added
  by this card. It decodes both PNGs, counts the pixels where any channel differs, groups them into regions, prints
  each render's count and regions in CSS px, and MAY write a picture of each difference: 1.0's render faded to gray,
  with every differing pixel red. It exits 1 if any pixel differs.
- **Finding a cause:** each region was cut out of both renders and compared by eye, then traced to 2.0's style sheets
  and components by the boxes and computed styles of the two running pages.

**1.0 was measured by behavior only**, as the card allows: its running page, started with its `tools/local-service`
and driven by 2.0's harness. Its scripts and style sheets were not read. What was read of it is marked *Measured on
1.0* below, and was one of these: an element's painted box (`getBoundingClientRect`), its computed style
(`getComputedStyle`), or a screenshot. **For two SVG shapes, the bell's and the clock hand's, the drawn shape was read
from the running page's DOM** (the `d` attribute of its `<path>`, and the `<svg>` element's markup), since no box or
style gives a path. That was told to the architect on 2026-12-18, as a reading of the page's markup that goes beyond
boxes and styles.

## The six known differences

| Difference | Settled | How |
| --- | --- | --- |
| The clock hand's stroke and shape | Fixed | [The clock hand](#the-clock-hand) |
| Body `tabular-nums` | Fixed, and `page/departed/departed.css` drops its override | [Figures](#figures) |
| The iPad's 1.00 label, and the "All" in the back link | Fixed | [The chart's labels](#the-charts-labels), [The back link](#the-back-link) |
| The trend arrow's shape, and the "1.25" label | Fixed | [The clock hand](#the-clock-hand), [The chart's labels](#the-charts-labels) |
| The `.rt` line-height | Fixed | [The RTR](#the-rtr) |
| The slot's 112.45 px against 112.5 | Fixed, with a fix to the glide it exposed | [The slots](#the-slots) |

## What was fixed

### The clock hand

*Measured on 1.0:* the hand's `<svg>` markup and its box on a Card and on the hero.

- **The shape:** a shaft from 4 to 19 and a head 6 units each way, `M4 12h15M13 6l6 6-6 6`, in a 24-unit square,
  stroked 4 units wide with round caps and joins, so the tip is inked to 21, and the square clips the stroke. 2.0 drew
  `M4 12H19.6M14.4 6.8L19.6 12L14.4 17.2` at a 2.4-unit stroke, with the square's `overflow: visible`.
- **The place:** the square is 0.8 em, its corner on the last digit's center (`top: 50%; left: 50%`), and one
  transform, `translate(-50%, -50%) rotate(θ) translateX(0.9em)`, centers it, turns it to its hour and moves it out
  0.9 em. 2.0 turned an inner `<g>` and moved the square by variables, 0.8 em flat and 0.566 em on a diagonal, where
  1.0's is 0.9 em and 0.636 em. A transform is not rounded to a 64th of a px as layout is, so only 1.0's exact
  transform gave 1.0's anti-aliasing.
- **The Card does not clip:** a Card no longer has `overflow: hidden` (*measured*: 1.0's Card is `overflow:
  visible`).
- `page/kit/hand.tsx`, `page/frame/frame.css`, `page/overview/overview.css`, `page/project/project.css`.

### The RTR

*Measured on 1.0:* the computed `line-height`, `display` and `padding-right` of `.rt`, and its box.

- `.rt` is a flex row, centered, with `line-height` inherited, 1.35, and `padding-right: 0.883em` for the hand's
  reach. 2.0 set `line-height: 1` and placed the hand by a `--digit-half` variable. The hero's big figure is a flex
  row too, and its last digit a block, so that the hand's square is centered on it as on a Card.

### Figures

*Measured on 1.0:* the computed `font-variant-numeric` of the body and of every element with a figure.

- **The body is not `tabular-nums`.** 1.0 sets tabular figures on the numbers alone: the Health box's age, the RTR,
  the hero's figure, the chart's labels, the tiles, the meter's caption and the log's times and figures. 2.0 set them
  on the body and turned them off again with `normal` in places; text with a digit in it, a name or a blurb, drew the
  wrong digit widths. `page/departed/departed.css`'s `normal` override is gone with it.

### The chart's labels

*Measured on 1.0:* each label's box, against its value's.

- **The 1.00 label on the iPad and the 1.25 label:** the chart's `one` and `endAt` are no longer rounded, and a
  label's line box, 11 px at 1.35, starts 7.5 px above its value by `transform: translateY(-7.5px)`, where 2.0 used a
  margin. The boxes matched with a margin, but the pixels did not, for the same reason as the hand: layout rounds to a
  64th of a px, and a transform does not. The dashed line's points keep two decimals, as before.

### The back link

*Measured on 1.0:* the computed `text-align` of the back link.

- "All projects" is centered in its box (`text-align: center`), where 2.0 set `left`.

### The slots

*Measured on 1.0:* the boxes of the slots and the GO CODE REVIEW line on the phone.

- **112.5 px, not 112.45:** 1.0 leaves the GO CODE REVIEW line 38 px, the 10 px gap and its 28.2 px line in whole
  px, so six half slots on a 402 x 874 phone are 112.5 px. `DONE_ROOM` in `page/overview/model.ts` is now 38, where it
  was 38.2.
- **The glide it exposed:** with whole-px slots, the browser suite's UX-235 case "On the phone, 9 slots scrolled to
  the end do not jump as the warning line comes and as it goes" failed: as the line went, every card moved 1 px
  (-183.125, then -182.125). The section's `clientHeight` grows in whole px, 710 to 790, while the overview's padding
  that holds the scroll grew by the exact room, 79.875 px, so the scroll's range shrank by 0.125 px and the scroll was
  clamped by a whole px. `planArea` in `page/motion/plan.ts` now rounds that padding up to a whole px, an empty
  fraction of a px below the last card that is gone at rest. All 18 UX-235 cases pass with it, and so does the whole
  suite. This is the one change of this card outside the style sheets and the shapes; the look needs it, and it is a
  line.

### Smaller differences

| What | 2.0 had | Now, as 1.0 | Measured on 1.0 |
| --- | --- | --- | --- |
| The bell's clapper | Another path | `M10.3 21a1.94 1.94 0 0 0 3.4 0` | Its `d` |
| The bell's slash | Another path | `M3 3l18 18` | Its `d` |
| `:root`'s color scheme | `color-scheme: dark` | None (`normal`) | Computed style |
| The font stack | `"Inter", system-ui, sans-serif` | `"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Computed style |
| The header's line heights | `h1` 1, `.word` 34 px | Inherited | Computed style, boxes |
| The Health box's figures | `line-height: 1` | `tabular-nums`, inherited line height | Computed style |
| A name's first fit | The room in whole px | The room to the fraction of a px, then whole px while it shrinks | Boxes, font sizes |
| The tap highlight | Off on the body | Off on the buttons, the Cards, the back link and the GO CODE REVIEW line; the browser's own on the mark and the wordmark | Computed style |
| `#pages`'s overscroll | `none` | `contain auto` | Computed style |
| A display's sideways overflow | `hidden`, with its own `overscroll-behavior` | `auto`, with no scrollbar drawn | Computed style |

The last three change no render; they are what the page does under a finger, and were found with the computed styles.

## What still differs

| Render | Pixels | Cause | For turn 6 |
| --- | ---: | --- | --- |
| `iphone-16-pro/overview-waiting` | 556 | Before the first good poll, 2.0 draws the overview's display and its dot. 1.0 draws no display and no dot: its `#dots` is empty, 8 px tall (*measured*: boxes) | Behavior of the frame and the dots: draw no display before the first good poll. Small: one condition |
| `ipad-air-11/overview-waiting` | 319 | The same | The same |
| `ipad-air-11/overview-offline` | 774 | A silent card's blurb reads "Agent silent for 37m" in 2.0 and "32m" in 1.0, after five minutes OFFLINE. 2.0's `blurbOf` counts to the page's clock, `now - updated_at`; 1.0 counts to the last good poll, or to the server's time (*measured*: text) | Behavior: which clock a silent card's age counts to. Small, once 1.0's rule is settled by the ledger or the running 1.0. The phone's render does not show the card |

## Found on the way

Off screen in the renders, or not drawn at all, so no count shows them. Each is behavior or markup, not look, and goes
to the architect for turn 6.

- **A red, silent display's hero:** in `overview-stale`, the display of `paper-kite T03`, red and silent, reads "RTR ·
  sharp down" with its hand in 1.0, and "RTR" with no hand in 2.0 (*measured*: text and boxes). `heroOf` in
  `page/project/model.ts` drops the hand when the page's own `callReason` is `silent`; 1.0 keys it on the server's
  `reason`. Small.
- **The Cards are `<button>` elements in 1.0**, and `div.pc` in 2.0 (*measured*: tag names). Focus and the keyboard
  differ; the look does not. Small, with care for the motion's selectors.
- **The wordmark has `cursor: pointer` in 1.0** (*measured*: computed style). A pointer, not a pixel.
- **1.0's Health box sets 13 px, `nowrap` and `tabular-nums` on itself**, 2.0's on its `b` (*measured*: computed
  style). Nothing drawn differs.
- **The log's percent column is 48 px wide in 1.0 and 46 px in 2.0**, with the same right edge and the same pixels
  (*measured*: boxes).
- **1.0's `section.page` is a flex column, 2.0's a block**, with the same boxes (*measured*: computed style).

## Every render

Differing pixels per render, before #0139's fixes (2.0 at `main` `6115842`) and after them.

| Device | State | Before | After |
| --- | --- | ---: | ---: |
| `iphone-16-pro` | `overview-all-done` | 187 | 0 |
| `iphone-16-pro` | `overview-bell-off` | 36,296 | 0 |
| `iphone-16-pro` | `overview-bell-on` | 36,237 | 0 |
| `iphone-16-pro` | `overview-breath-peak` | 77,036 | 0 |
| `iphone-16-pro` | `overview-empty` | 79 | 0 |
| `iphone-16-pro` | `overview-full-slots` | 36,236 | 0 |
| `iphone-16-pro` | `overview-full-slots-keyboard` | 28,079 | 0 |
| `iphone-16-pro` | `overview-half-slots` | 72,817 | 0 |
| `iphone-16-pro` | `overview-half-slots-keyboard-review` | 76,912 | 0 |
| `iphone-16-pro` | `overview-offline` | 72,853 | 0 |
| `iphone-16-pro` | `overview-scrolled` | 136,699 | 0 |
| `iphone-16-pro` | `overview-sign-in` | 74,149 | 0 |
| `iphone-16-pro` | `overview-small-blocks` | 41,065 | 0 |
| `iphone-16-pro` | `overview-stale` | 73,626 | 0 |
| `iphone-16-pro` | `overview-waiting` | 599 | 556 |
| `iphone-16-pro` | `project-departed` | 3,588 | 0 |
| `iphone-16-pro` | `project-done` | 43 | 0 |
| `iphone-16-pro` | `project-done-bottom` | 43 | 0 |
| `iphone-16-pro` | `project-gray-silent` | 1,051 | 0 |
| `iphone-16-pro` | `project-gray-silent-bottom` | 1,051 | 0 |
| `iphone-16-pro` | `project-gray-too-early` | 1,030 | 0 |
| `iphone-16-pro` | `project-gray-too-early-bottom` | 1,030 | 0 |
| `iphone-16-pro` | `project-green` | 3,839 | 0 |
| `iphone-16-pro` | `project-green-bottom` | 992 | 0 |
| `iphone-16-pro` | `project-red` | 3,895 | 0 |
| `iphone-16-pro` | `project-red-bottom` | 43 | 0 |
| `iphone-16-pro` | `project-small-block` | 43 | 0 |
| `iphone-16-pro` | `project-yellow` | 3,872 | 0 |
| `iphone-16-pro` | `project-yellow-bottom` | 1,028 | 0 |
| `ipad-air-11` | `overview-all-done` | 193 | 0 |
| `ipad-air-11` | `overview-bell-off` | 37,351 | 0 |
| `ipad-air-11` | `overview-bell-on` | 37,262 | 0 |
| `ipad-air-11` | `overview-breath-peak` | 55,998 | 0 |
| `ipad-air-11` | `overview-empty` | 56 | 0 |
| `ipad-air-11` | `overview-full-slots` | 37,261 | 0 |
| `ipad-air-11` | `overview-full-slots-keyboard` | 34,204 | 0 |
| `ipad-air-11` | `overview-half-slots` | 60,112 | 0 |
| `ipad-air-11` | `overview-half-slots-keyboard-review` | 57,214 | 0 |
| `ipad-air-11` | `overview-offline` | 84,637 | 774 |
| `ipad-air-11` | `overview-scrolled` | 188,872 | 0 |
| `ipad-air-11` | `overview-sign-in` | 85,739 | 0 |
| `ipad-air-11` | `overview-small-blocks` | 22,816 | 0 |
| `ipad-air-11` | `overview-stale` | 84,605 | 0 |
| `ipad-air-11` | `overview-waiting` | 352 | 319 |
| `ipad-air-11` | `project-departed` | 2,303 | 0 |
| `ipad-air-11` | `project-done` | 1,142 | 0 |
| `ipad-air-11` | `project-done-bottom` | 1,860 | 0 |
| `ipad-air-11` | `project-gray-silent` | 1,164 | 0 |
| `ipad-air-11` | `project-gray-silent-bottom` | 1,848 | 0 |
| `ipad-air-11` | `project-gray-too-early` | 1,650 | 0 |
| `ipad-air-11` | `project-gray-too-early-bottom` | 1,661 | 0 |
| `ipad-air-11` | `project-green` | 2,393 | 0 |
| `ipad-air-11` | `project-green-bottom` | 2,259 | 0 |
| `ipad-air-11` | `project-red` | 2,701 | 0 |
| `ipad-air-11` | `project-red-bottom` | 1,750 | 0 |
| `ipad-air-11` | `project-small-block` | 81 | 0 |
| `ipad-air-11` | `project-yellow` | 3,186 | 0 |
| `ipad-air-11` | `project-yellow-bottom` | 3,127 | 0 |
| **All 58** | | **1,598,215** | **1,649** |
