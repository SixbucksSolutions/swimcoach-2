# The look: 2.0's renders against 1.0's

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-18 by the T05-S02 dev lead (localswim #0139).** Every reference state, on both devices, rendered
> by 2.0's page and compared pixel by pixel with 1.0's renders in [`design/v1-reference/`](../../design/v1-reference/).
> Every difference's cause was found in 2.0's code. Those whose fix is look-only and small are fixed by #0139's pull
> request; the rest are explained below, with their size, for turn 6's fix cards. **The clock hand's shape and place,
> and the bell's clapper and slash, are left for a fresh session** ([Why the hand and the bell are not fixed
> here](#why-the-hand-and-the-bell-are-not-fixed-here)).
>
> **Updated 2026-12-18 by the T06-S05 dev lead (localswim #0149), for the clock hand only:** the hand now matches 1.0's
> pixel for pixel in all 31 renders that show one, drawn by a session that has not seen 1.0's markup ([The
> clock hand](#the-clock-hand)).
>
> **Updated 2026-12-18 by the T06-S03 dev lead (localswim #0147), for the bell, the waiting renders and the dots' row:**
> the bell now matches 1.0's pixel for pixel in all 58 renders, drawn from measurements of 1.0's renders by a session
> that has not seen 1.0's markup ([The bell](#the-bell)).

## The answer

**No pixel differs across the 58 renders: every one is identical to 1.0's.** Counted on localswim #0147's branch with
`main` at `6e56b12` merged in, so with #0145, #0146, #0148 and #0149's changes in it, by `tools/look-diff`, which exits
0.
After #0139, at `main`'s `d335e32`, 53,963 pixels differed, and before #0139, 1,598,215. Each difference this document
named for turn 6 is fixed:

| Difference | Pixels | Renders | Fixed by |
| --- | ---: | ---: | --- |
| The clock hand's shape and place | 0, from 49,958 | 0, from 31 | #0149 |
| The bell's clapper and slash | 0, from 2,356 | 0, from 58 | #0147 |
| Before the first good poll, a dot 1.0 does not draw | 0, from 875 | 0, from 2 | #0147 |
| A silent agent's age after five minutes OFFLINE | 0, from 774 | 0, from 1 | #0148 |

The last row was behavior, not look ([What still differs](#what-still-differs)).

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
(`getComputedStyle`), or a screenshot.

### Why the hand and the bell are not fixed here

**This card's first commit, `9f61c07`, drew the hand and the bell from 1.0's markup.** For those two SVG shapes the
dev lead read the drawn shape from 1.0's running page's DOM (each `<path>`'s `d` attribute, and the hand's `<svg>`
element's markup), and told the architect. The architect ruled on 2026-12-18 that markup copied from 1.0 is not
behavior. So the next commit took those shapes out of 2.0 and put main's back, and this document holds no path data.
`9f61c07` stays in the history, as the architect decided; the record of what was read is with the architect. The dev
lead who read them MUST NOT draw these two shapes. A fresh session draws them from the measurements under
[What still differs](#what-still-differs).

## The six known differences

| Difference | Settled | How |
| --- | --- | --- |
| The clock hand's stroke and shape | The stroke is fixed by #0139, the shape and place by #0149 | [The clock hand](#the-clock-hand) |
| Body `tabular-nums` | Fixed, and `page/departed/departed.css` drops its override | [Figures](#figures) |
| The iPad's 1.00 label, and the "All" in the back link | Fixed | [The chart's labels](#the-charts-labels), [The back link](#the-back-link) |
| The trend arrow's shape, and the "1.25" label | The label is fixed. The arrow is the clock hand, fixed by #0149 | [The chart's labels](#the-charts-labels), [The clock hand](#the-clock-hand) |
| The `.rt` line-height | Fixed | [The RTR](#the-rtr) |
| The slot's 112.45 px against 112.5 | Fixed, with a fix to the glide it exposed | [The slots](#the-slots) |

## What was fixed

### The clock hand

*Measured on 1.0:* the computed style of the hand's `<path>`.

- **The stroke:** 4 units wide, 1.0's computed `stroke-width` of 4px in the hand's 24-unit square, where 2.0's was
  2.4. Round caps and joins, as 2.0's were. `svg.hand` in `page/frame/frame.css`.
- **The Card does not clip:** a Card no longer has `overflow: hidden` (*measured*: 1.0's Card is `overflow:
  visible`).
- **Nothing else of the hand changed in #0139.** Its shape, its square and its place stayed main's until #0149, below.

**#0149 drew the hand's shape and place**, a session that has not seen 1.0's markup. *Measured on 1.0:* boxes,
computed styles and pixels only, of 1.0's running page, started with its `tools/local-service` and driven by 2.0's
reference harness, and of 1.0's renders in `design/v1-reference/`. The hand was found by its computed `stroke-width`,
4px, never by a tag, a class or a selector, and no markup or path data was read.

- **Its square and place:** the `svg` is a 0.8 em square (41.59375 px at a 52 px RTR, 51.1875 px at the hero's 64 px),
  at `left: 50%` and `top: 50%` of the last digit, with a transform of `translate(-50%, -50%)`, then the turn, then
  0.9 em out the way it points. For example, 1.0's computed transform of a straight-down hand at 64 px is
  `matrix(0, 1, -1, 0, -25.59375, 32.006248)`: -25.59375 is half the square, and 32.006248 is 0.9 em less half the
  square. 2.0's computed `transform`, `transform-origin`, `left`, `top`, `width` and `height` now equal 1.0's on every
  hand of `overview-half-slots`, on both devices. `svg.hand` in `page/frame/frame.css` sets the square and the
  transform. The overview's and the hero's rules only put it at the last digit's center.
- **Its shape:** drawn flat, pointing at 3 o'clock, and turned by the transform. The box of 1.0's stroked shape is 15
  by 12 units, from 4 to 19 along the hand and 6 to 18 across it. The ink of 1.0's `iphone-16-pro/project-red.png`,
  read column by column at 6.4 device px a unit, has each arm's cap centered at 13 units along and 6 or 18 across,
  with edges at 45 degrees to the tip. So a shaft from 4 to 19 on the middle line, and two arms from (13, 6) and
  (13, 18) to (19, 12), in `page/kit/hand.tsx`.
- **The result:** the 31 renders with a hand differed from 1.0's by 49,958 pixels, and now by none. Each of those
  renders' remaining pixels is the bell's, or on the iPad's `overview-offline` the bell's and the silent age's.

### The bell

**#0147 drew the bell's clapper and slash**, a session that has not seen 1.0's markup. *Measured on 1.0:* the pixels
of its renders in `design/v1-reference/`, nothing else. Anyone MAY redo it with these steps and numbers.

- **The grid:** on the phone, 3 device px a CSS px, the bell's `<svg>` is 18 CSS px square at CSS (362, 18). Its 24-unit
  grid starts at device (1086, 54), and a unit is 2.25 device px. Coverage is each pixel's share of the way from the
  ground's color to the ink's, averaged over the three channels: `overview-bell-on` draws `--bg` ink on a `--text`
  disc, and `overview-bell-off` `--dim` ink on a `--panel` disc.
- **The clapper's sag:** the clapper is an arc below the chord at y = 21 units, between ends at x = 10.3 and 13.7, a
  half chord h = 1.7, the same ends as main's: the caps' outer columns are the same in both renders. Its lowest point
  is at x = 12 units, the pixel edge between device columns 1112 and 1113. Over those two columns, from y = 19 to 24
  units, the coverage-weighted mean of the pixels' centers is the stroke's center line. In 1.0's `overview-bell-on`
  on the phone it is at y = 21.972 units, a sag s = 0.972 below the chord, and the stroke is 2.901 units thick there:
  the summed coverage of the two columns over two, in units. That thickness is the on bell's: 2.0 draws the bell with
  a `stroke-width` of 2.8 (`page/alerts/alerts.css:42`) and the off bell with 2.2, so it was read from
  `overview-bell-on`.
- **The control:** the same step on main's `overview-bell-on` at `d335e32`, whose clapper is a radius of 2 units, so
  a true sag of 2 - sqrt(4 - 1.7^2) = 0.946, reads 0.899. The method reads 0.047 low. So 1.0's sag is about 0.972 +
  0.047 = 1.019.
- **The clapper's radius:** r = (h^2 + s^2) / (2 s) = (2.89 + 1.038) / 2.038 = 1.93 units, measured. Uncorrected it
  would be 1.973, and main's 2.057.
- **The clapper's fit:** each candidate was drawn by WebKit at the phone's scale and compared with 1.0's render in
  device pixels inside the bell's box. Over h in {1.66, 1.68, 1.70, 1.72, 1.74}, r in {1.88, 1.91, 1.94, 1.97} and
  the chord's y in {20.95, 21, 21.05}, only h 1.7, r 1.94 and y 21 differs by 0 pixels. The next best differ by 25 (r
  1.94 with y 20.95 or 21.05), then 34 (h 1.72, r 1.97). So the radius is 1.94, within the measurement's 0.01.
- **The slash's ends:** along its center line, the diagonal x = y, coverage sampled every 0.01 unit with bilinear
  interpolation reaches one half at the round caps' tips. In 1.0's `overview-bell-off` on the phone that is at 2.26
  and 21.74 units on each axis. A cap's tip is half the stroke beyond its end, 1.1 / sqrt(2) = 0.778 on each axis, so
  the ends are at 3.04 and 20.96. The stroke's 2.2 units is 2.0's own value, the off bell's `stroke-width` in
  `page/alerts/alerts.css:48`, not a measurement of 1.0; the slash's fit, below, drawn with that stroke and differing by
  0 pixels, confirms it. The control, main's slash from 2 to 22, has its tips at 1.27 and 22.73, so its ends, corrected
  for the caps in the same way, read 2.05 and 21.95, 0.05 in from each true end. So 1.0's slash runs from about 2.99 to
  21.01 units.
- **The slash's fit:** ends swept around 3 and 21 on each axis, alone and together, put (3, 3) to (21, 21) best, with 0
  pixels differing.
- **The scripts are not kept.** They were scratch files of #0147's session. To rewrite them:
  - *The coverage script* decodes a render with `tools/look-diff/png.ts`, turns each device pixel into coverage as
    above, and does the two measurements above in the grid above: the clapper's two columns from y = 19 to 24 units
    in `overview-bell-on`, and the slash's center line in `overview-bell-off`, from 0.5 units in for its start and
    from 23.5 units in for its end, stepping 0.01 unit until coverage reaches one half.
  - *The fit script* writes one page of candidate bells, each a `<button>` with the off or on look's class and an
    `<svg viewBox="0 0 24 24">` of the candidate's paths, styled with 2.0's `page/alerts/alerts.css` and the page's
    colors, placed at whole CSS px 40 px apart. It shoots the page in WebKit at the phone's viewport, 402 wide, and 3
    device px a CSS px. For each candidate it counts the device pixels whose color differs from 1.0's render, over the
    square from 6 to 28 CSS px inside the candidate's place, against the same square of the bell's place in 1.0's
    render, whose top left is at CSS (354, 10). A candidate's count could change by a few pixels with its place on the
    page, so the fit only ranks candidates, and the real page, below, is the proof.
- **The result, on the real page:** `dev/webkit-slot.sh node acceptance/ui/reference.ts --local dist/page --out
  <folder> --only bell`, then `tools/look-diff`. The bell's pixels went from 44 on and 103 off on the phone, and 34
  on and 123 off on the iPad, to 0 on all four. Across all 58 renders the bell differed by 2,356 pixels, and now by
  none. `page/alerts/alerts.tsx` draws the clapper `M10.3 21a1.94 1.94 0 0 0 3.4 0` and the slash `M3 3l18 18`.

### The RTR

*Measured on 1.0:* the computed `line-height`, `display` and `padding-right` of `.rt`, and its box.

- `.rt` is a flex row, centered, with `line-height` inherited, 1.35, and `padding-right: 0.883em`, 1.0's computed
  value. 2.0 set `line-height: 1` and a padding of its own, by a `--digit-half` variable. The hero's big figure is a
  flex row too, and its last digit a block (*measured*: boxes), laid out as 1.0's to the 64th of a px. The hand still
  hangs from the last digit as main placed it.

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
  suite.

**This card changes four things outside the style sheets**, each a line or two, and each measured on 1.0's page:
`planArea`'s rounding above; `DONE_ROOM` in `page/overview/model.ts`, 38 where it was 38.2 ([The slots](#the-slots));
the first guess of `fitTitle` in `page/overview/overview.tsx`, which takes the room to the fraction of a px
([Smaller differences](#smaller-differences)); and `chartOf` in `page/project/model.ts`, whose `one` and `endAt` are no
longer rounded ([The chart's labels](#the-charts-labels)).

### Smaller differences

| What | 2.0 had | Now, as 1.0 | Measured on 1.0 |
| --- | --- | --- | --- |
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
| All 58 renders: the bell, top right | 0, from 2,356 | Fixed by #0147. The clapper's outline differed by about one device pixel all round, and 2.0's slash reached about 1 CSS px further at each end than 1.0's (screenshots, `overview-bell-on` and `overview-bell-off` at 8x). Measured from 1.0's phone renders, with main's as the control: the clapper sags 0.972 units below its chord, which the control shows reads 0.047 low, so 1.019, and with a half chord of 1.7 that is a radius of (1.7^2 + 1.019^2) / (2 x 1.019) = 1.93. The slash's ink runs from 2.26 to 21.74 units, so with the 2.2-unit stroke's round caps, 1.1 / sqrt(2) on each axis, its ends are at 3.04 and 20.96, and with the control's 0.05, 2.99 and 21.01. A fit in WebKit, pixel by pixel, then gave a radius of 1.94 as the only one with no pixel differing, and the slash from 3 to 21 on both axes. No path data of 1.0's was read. Every pixel of the bell matches on both devices. Every step is in [The bell](#the-bell) | Done: `page/alerts/alerts.tsx` |
| `iphone-16-pro/overview-waiting` | 0, from 556 | Fixed by #0147. Before the first good poll, 2.0 drew the overview's display and its dot. 1.0 draws no display and no dot: its `#dots` is empty, 8 px tall (*measured*: boxes). 2.0 now draws no display before the first good poll, and the render matches 1.0's. 2.0's empty `#dots` was 14 px tall, which no render shows. *Measured on 1.0:* boxes and computed styles, before the first good poll and after it, on the phone, both iPads and the laptop. Its `#dots` has 2 px of padding above and 6 below and none at the sides, with 4 px between its buttons, each 16 by 24 with 8 px of padding above and below and 4 at the sides. So the empty row is 8 px tall and the full one 32. 2.0's row had 14 px below and 18 px tall, 20 px wide buttons. It now has 1.0's padding, gap and buttons, and every box of the row matches 1.0's, empty and full, on all four | Done: `displaysFor` in `page/frame/strip.ts`, and `#dots` in `page/frame/frame.css` |
| `ipad-air-11/overview-waiting` | 0, from 319 | The same | The same |
| `ipad-air-11/overview-offline` | 0, from 774 | Fixed by #0148. A silent card's blurb read "Agent silent for 37m" in 2.0 and "32m" in 1.0, after five minutes OFFLINE: 2.0's `blurbOf` counted to the page's clock, `now - updated_at`, and 1.0 counts to the last good poll, or to the server's time (*measured*: text). The render now matches 1.0's | Done |

## Found on the way

Off screen in the renders, or not drawn at all, so no count shows them. Each is behavior or markup, not look, and goes
to the architect for turn 6.

- **A red, silent display's hero:** in `overview-stale`, the display of `paper-kite T03`, red and silent, reads "RTR ·
  sharp down" with its hand in 1.0, and "RTR" with no hand in 2.0 (*measured*: text and boxes). `heroOf` in
  `page/project/model.ts` drops the hand when the page's own `callReason` is `silent`; 1.0 keys it on the server's
  `reason`. Small.
- **The Cards are `<button>` elements in 1.0**, and `div.pc` in 2.0. This finding came from the elements' tag names,
  which the architect ruled on 2026-12-18 are like class names (item 25 on Terry's list), so this card changes nothing
  for it. Focus and the keyboard differ; the look does not. Small, with care for the motion's selectors.
- **1.0's `h1` itself has `cursor: pointer`**, and 2.0's had it only on the mark and the wordmark, so the gap between
  them differed (*measured*: computed style). **Fixed by #0147**, with the behavior behind it: on a project display,
  a mouse click at the center of the 8 px gap, at 52, 27 on the phone, goes home on 1.0, scrolling the strip from
  804 to 0, and on the overview it does nothing. 2.0 stayed at 804 (*measured*: through 2.0's harness, with 1.0 started by its
  `tools/local-service`). The `h1` now has the pointer and takes the tap home itself. A touchscreen tap at the same
  point goes home on both, because WebKit moves a tap to the nearest element that takes one, so only a click tells
  the two apart.
- **1.0's Health box sets 13 px, `nowrap` and `tabular-nums` on itself**, 2.0's on its `b` (*measured*: computed
  style). Nothing drawn differs.
- **The log's percent column is 48 px wide in 1.0 and 46 px in 2.0**, with the same right edge and the same pixels
  (*measured*: boxes).
- **1.0's `section.page` is a flex column, 2.0's a block**, with the same boxes (*measured*: computed style).

## Every render

Differing pixels per render, before #0139's fixes (2.0 at `main` `6115842`) and after them.

| Device | State | Before | After |
| --- | --- | ---: | ---: |
| `iphone-16-pro` | `overview-all-done` | 187 | 43 |
| `iphone-16-pro` | `overview-bell-off` | 36,296 | 2,887 |
| `iphone-16-pro` | `overview-bell-on` | 36,237 | 2,828 |
| `iphone-16-pro` | `overview-breath-peak` | 77,036 | 2,300 |
| `iphone-16-pro` | `overview-empty` | 79 | 43 |
| `iphone-16-pro` | `overview-full-slots` | 36,236 | 2,827 |
| `iphone-16-pro` | `overview-full-slots-keyboard` | 28,079 | 1,514 |
| `iphone-16-pro` | `overview-half-slots` | 72,817 | 2,646 |
| `iphone-16-pro` | `overview-half-slots-keyboard-review` | 76,912 | 2,300 |
| `iphone-16-pro` | `overview-offline` | 72,853 | 1,714 |
| `iphone-16-pro` | `overview-scrolled` | 136,699 | 1,653 |
| `iphone-16-pro` | `overview-sign-in` | 74,149 | 1,714 |
| `iphone-16-pro` | `overview-small-blocks` | 41,065 | 43 |
| `iphone-16-pro` | `overview-stale` | 73,626 | 43 |
| `iphone-16-pro` | `overview-waiting` | 599 | 599 |
| `iphone-16-pro` | `project-departed` | 3,588 | 1,167 |
| `iphone-16-pro` | `project-done` | 43 | 43 |
| `iphone-16-pro` | `project-done-bottom` | 43 | 43 |
| `iphone-16-pro` | `project-gray-silent` | 1,051 | 43 |
| `iphone-16-pro` | `project-gray-silent-bottom` | 1,051 | 43 |
| `iphone-16-pro` | `project-gray-too-early` | 1,030 | 43 |
| `iphone-16-pro` | `project-gray-too-early-bottom` | 1,030 | 43 |
| `iphone-16-pro` | `project-green` | 3,839 | 1,704 |
| `iphone-16-pro` | `project-green-bottom` | 992 | 43 |
| `iphone-16-pro` | `project-red` | 3,895 | 1,511 |
| `iphone-16-pro` | `project-red-bottom` | 43 | 43 |
| `iphone-16-pro` | `project-small-block` | 43 | 43 |
| `iphone-16-pro` | `project-yellow` | 3,872 | 1,511 |
| `iphone-16-pro` | `project-yellow-bottom` | 1,028 | 43 |
| `ipad-air-11` | `overview-all-done` | 193 | 33 |
| `ipad-air-11` | `overview-bell-off` | 37,351 | 2,400 |
| `ipad-air-11` | `overview-bell-on` | 37,262 | 2,311 |
| `ipad-air-11` | `overview-breath-peak` | 55,998 | 1,292 |
| `ipad-air-11` | `overview-empty` | 56 | 33 |
| `ipad-air-11` | `overview-full-slots` | 37,261 | 2,310 |
| `ipad-air-11` | `overview-full-slots-keyboard` | 34,204 | 1,590 |
| `ipad-air-11` | `overview-half-slots` | 60,112 | 1,634 |
| `ipad-air-11` | `overview-half-slots-keyboard-review` | 57,214 | 1,292 |
| `ipad-air-11` | `overview-offline` | 84,637 | 2,245 |
| `ipad-air-11` | `overview-scrolled` | 188,872 | 1,604 |
| `ipad-air-11` | `overview-sign-in` | 85,739 | 1,471 |
| `ipad-air-11` | `overview-small-blocks` | 22,816 | 33 |
| `ipad-air-11` | `overview-stale` | 84,605 | 33 |
| `ipad-air-11` | `overview-waiting` | 352 | 352 |
| `ipad-air-11` | `project-departed` | 2,303 | 903 |
| `ipad-air-11` | `project-done` | 1,142 | 33 |
| `ipad-air-11` | `project-done-bottom` | 1,860 | 33 |
| `ipad-air-11` | `project-gray-silent` | 1,164 | 33 |
| `ipad-air-11` | `project-gray-silent-bottom` | 1,848 | 33 |
| `ipad-air-11` | `project-gray-too-early` | 1,650 | 33 |
| `ipad-air-11` | `project-gray-too-early-bottom` | 1,661 | 33 |
| `ipad-air-11` | `project-green` | 2,393 | 843 |
| `ipad-air-11` | `project-green-bottom` | 2,259 | 361 |
| `ipad-air-11` | `project-red` | 2,701 | 900 |
| `ipad-air-11` | `project-red-bottom` | 1,750 | 805 |
| `ipad-air-11` | `project-small-block` | 81 | 33 |
| `ipad-air-11` | `project-yellow` | 3,186 | 900 |
| `ipad-air-11` | `project-yellow-bottom` | 3,127 | 910 |
| **All 58** | | **1,598,215** | **53,963** |
