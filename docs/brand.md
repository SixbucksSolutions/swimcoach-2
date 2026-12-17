# swimcoach brand guide

Started 2026-11-13. It records what Terry has chosen, with the measurements behind each choice, so the
app, the docs and any later surface stay one family with each other and with localswim. RFC 2119
keywords; the capitals are load-bearing.

**Status of each section:** *Settled* means Terry chose it. *Open* means it is waiting on him.

## 1. The family

swimcoach is a sibling of [localswim](https://github.com/TerryOtt/localswim): localswim is the board,
swimcoach watches many boards. The family shows in three shared things: the localswim mark, the
localswim bar colors, and the Inter typeface. A new surface SHOULD reuse one of those before it invents
anything.

## 2. The mark (settled)

![The swimcoach mark](../design/logo/swimcoach-512.png)

The localswim mark, unchanged, on a stack of two gray boards stepping up and right. Full construction,
regeneration commands and rejected ideas: [`design/logo/README.md`](../design/logo/README.md).

- `design/logo/swimcoach.svg` is the **one definition**. Every other copy MUST be generated from it.
- The mark MUST NOT be recolored, redrawn, outlined or placed on a busy background.
- Minimum size: 16 px, the browser tab. It was tested there on dark and light tab bars.
- In the status line the mark is 34 × 34 px, the bell's height, 8 px from a 22 px wordmark (Terry,
  2026-11-15, card #0048; it was 26 px beside a 16 px wordmark). Tapping either goes to the overview.
  The health box and the bell share the same 34 px height on one center line (card #0049).
  (Screen-part names, such as status line, card display area, title line and detail blurb, are defined
  in `docs/concept.md` section 2.)
- The iPhone home-screen icon is `swimcoach-touch-180.png`: full bleed on `#0b0f14`.

## 3. The wordmark (settled)

- Always one lowercase word, **swimcoach**, set in Inter 700, with `letter-spacing:.02em` in the status line.
- **Two tones: "swim" in lane blue `#85B8FF`, "coach" in lane amber `#E2A100`.** Both are the mark's own
  bar colors, so the word and the mark read as one identity. Terry chose this (W2) on 2026-11-13: it
  "pops so well and looks very deliberate/intentional without being in your face about it."
- On the page ground `#0b0f14`: blue 9.42:1, amber 8.54:1. Both clear AAA.
- **"swim" is localswim's wordmark blue**, so the word the two products share wears the same color in
  both.
- The wordmark colors MUST come from the brand colors (section 5), never the status colors.
- **"coach" amber and the attention yellow are deliberately "visually related but emotionally
  distinct"** (Terry, 2026-11-13). In his words, coach "feels warm and inviting", while the yellow card
  means "hey you should pay more attention here. It isn't _bad_ but it is slipping in a direction you
  want to know about." The two MUST stay related and MUST NOT be merged. What keeps them apart is
  measurable: lane amber `#E2A100` is darker and more orange (hue 43°, lightness 44%) and only ever
  appears as small text in the status line. The attention yellow `#facc15` is brighter (hue 48°,
  lightness 54%) and only ever appears as a large card fill. A change that moves either one toward the
  other, or uses amber as a fill or yellow as text in the status line, would erase the distinction.
- The other candidates are in `design/logo/candidates-wordmark.png`. Green "coach" (W1, W4) was set aside
  because it sits beside the green LIVE box, two different greens touching.

## 4. Typeface (settled)

**Inter**, v4.1, Latin subset, embedded in the page. Credit and license: `THIRD-PARTY-NOTICES.md` and
`third_party/inter/`. Numbers that change in place (RTR, counts, times) use `font-variant-numeric:
tabular-nums` so they do not jitter.

## 5. Color

The palette has three parts: **four core brand colors**, a **neutral ramp**, and **status colors**. Every
color in the page MUST come from a token (V1's are in `public/css/base.css` `:root`), and the token MUST be listed
here, so V2 needs only this section. (The approved mock, `mocks/index.html`, has its own copy; the page's are the ones in force.) A new
hex needs a reason written in this section first. Applied 2026-11-13, when the mock's 45 one-off colors
were folded into these tokens.

### Core brand colors (settled)

Four colors, all from the mark, which is the usual 4 ± 1 for a brand. Measured on the mark's ground by
localswim:

| Token | Name | Hex | On `#1D2125` | Used for |
|---|---|---|---|---|
| `--lane-blue` | Lane blue | `#85B8FF` | 7.94:1 | "swim" in the wordmark, mock controls |
| `--lane-amber` | Lane amber | `#E2A100` | 7.20:1 | "coach" in the wordmark |
| `--lane-green` | Lane green | `#4BCE97` | 8.16:1 | Good news, through `--ok` (below) |
| `--board` | Board slate | `#1D2125` | (ground) | The mark's board, the GO CODE REVIEW line, the "off the board" notice on a display, and `--panel2`'s uses (below) |

### Neutral ramp (settled)

One slate ramp, darkest to lightest. It includes the mark's back boards, so the page's grays and the
logo's grays are the same grays.

| Token | Hex | Used for |
|---|---|---|
| `--bg` | `#0b0f14` | Page; the bell when alerts are on |
| `--panel` | `#131a22` | Tiles, the mock's scenario sheet |
| `--panel2` | `= --board` | Health box while it waits for the first good poll, bar tracks |
| `--line` | `#243140` | Borders, dividers, the page dots, the RTR chart's axes |
| `--stack-1` | `#3B4550` | The gray card (too early to call, or agent silent); the mark's middle board |
| `--stack-2` | `#5A6573` | Lane shades; the mark's back board |
| `--faint` | `#5f7082` | Axis labels, footers (3.78:1, deliberately quiet) |
| `--dim` | `#93a3b3` | Secondary text; done (7.44:1 on `--bg`) |
| `--text` | `#e8eef4` | Primary text (16.44:1); the bell's disc when alerts are on, inverting the off bell (UX-191); the whole bell at half strength while sound waits for a tap (UX-224) |

### Status colors (settled in part)

**Every status color is a call to action, and relaxing is an action.** Terry, 2026-11-13: "I like color
to push me to action -- and 'relaxing' is an action." A status color MUST name what Terry should do,
not just describe a state. Status colors MUST NOT be used for decoration.

| Color | Action it asks for |
|---|---|
| Green (LIVE, on-time card) | **Relax.** Look away; this is safe to ignore for now |
| Yellow (needs attention) | **Keep an eye on it.** Not bad, but slipping in a direction worth knowing |
| Red (GO TO KEYBOARD) | **Get up.** Only Terry can move this |
| Gray (not enough fresh data: too early to call, or the agent went silent) | **Nothing yet.** There is not enough fresh data to signal green or yellow, so do not try (Terry, 2026-11-14) |
| Slate (done) | **Nothing.** It is finished |
| Orange / red health box (STALE, OFFLINE) | **Distrust the page.** Everything below is old |

This is the same rule as the build-chain banner in Terry's global setup: loudness tracks what he can act
on. A color that asks for no action, or for an action he cannot take, wears out the reflex.

| Token | Meaning | Fill | Text on it | Contrast |
|---|---|---|---|---|
| `--ok-fill`, `--ok` | Good news: LIVE, on time | `#1B6445` | white, full opacity at rest | 7.11:1, AAA |
| `--risk` | Needs attention: running late, a small block over its hours, stalled, toss-up. Not bad, but slipping in a direction Terry wants to know about | `#facc15` | `#231a00` | 11.25:1 |
| `--bad-fill`, `--bad` | Needs Terry | `#dc2626` | white | 4.83:1, **not yet AAA** |
| `--done` (`= --dim`) | Finished: on a done project's display, the words, the big RTR, the chart's line and the Work bar | none, on `--bg` | `--dim` | 7.44:1 |

- **Color follows message: same message, same color; different message, different color.** This is
  the principle behind both the greens and the amber (section 3).
- **The LIVE box and the green cards share one green because they say the same thing: you can stop
  worrying.** Terry, 2026-11-13, in his words. LIVE: "hey relax this legit is fresh data, I know Terry
  has scars from stale dashboards showing good data when the system was actually on fire so I'm telling
  you stop worrying my dude." A green card: "current value is good plus trend is where it needs to be
  to safely ignore for now." Two shades of green here would claim two different messages, and that is
  why the eye read the old pair as a mistake.
- **Good news is lane green.** `--ok` is `--lane-green` itself, for green text on the page (9.68:1).
  `--ok-fill` is the same hue darkened until pure white on it measures 7.11:1. Light and dark, they are
  one green. A second green MUST NOT be introduced.
- **Green MUST only ever mean "safe to ignore".** It MUST NOT be used for decoration, or for anything
  merely positive that still wants a look. That is what keeps it trustworthy, and the LIVE box only works
  if it never says "relax" when the data is stale (concept.md section 3.1).
- **Done is quiet slate, not a color.** It used to be sky blue `#7dd3fc`, a near-twin of lane blue with a
  different meaning.
- **Two near-identical colors MUST NOT sit side by side** when they mean different things. The eye reads
  the pair as a mistake. Three such pairs were removed on 2026-11-13: two greens (`#166534` beside
  `#15803d`, then `#4ade80` against the mark's `#4BCE97`), and two blues (done sky against lane blue).
- The STALE (`#9a3412`) and OFFLINE (`#991b1b`) boxes, and the tinted warning flags, are single-use
  status shades and stay as literal values beside their rules. "Tinted shades" below gives every one.
- **`--bad` is `#f87171`**, the light red for text, lines and bars on the page ground (6.95:1 on `--bg`):
  a red display's RTR, call, chart line and Work bar, the Needs Terry lane on any display, and the
  needs-you flag's border. `--bad-fill` (`#dc2626`) is only ever a fill under white text: the GO TO KEYBOARD
  slot. The page also names the light red `--me` where it means "Terry's"; the two are one color (UX-265).

### Tinted shades (settled)

Single-use colors. A value with a token names it; every other value here is a literal in the page, beside its
rule. A V2 MAY give them tokens, and the colors MUST stay these (UX-264; the boxes UX-012 and UX-205; the gray
card UX-270).

| Part | Ground | Border | Text | Contrast |
|---|---|---|---|---|
| Warning line, in STALE, OFFLINE and SIGN IN | `#3b1408` | `#fb923c` | `#fed7aa` | 12.03:1 |
| Needs-you flag on a project display | `#2a1215` | `--bad` `#f87171` | `#fecaca` | 12.14:1 |
| Silent flag on a project display | `#231c10` | `#7c5e10` | `#fde68a` | 13.54:1 |
| Gray card, too early or silent | `--stack-1` `#3B4550` | None | `#e2e8f0` | 7.91:1 |
| Yellow card | `--risk` `#facc15` | None | `#231a00` | 11.25:1 |
| STALE box | `#9a3412` | None | white | 7.31:1 |
| OFFLINE and SIGN IN box | `#991b1b` | None | white | 8.31:1 |

### Contrast (settled)

- White on the good-news green MUST clear WCAG AAA (7:1), at full opacity, at rest. Terry, 2026-11-13.
  A 0.3 s change of state MAY dim fill and text together, so the contrast dips only while the state
  is visibly changing (Terry, 2026-11-14: "At rest only"; section 6, the Health box fade).
- AAA for the other pairings is not yet required. Measured shortfalls are listed in `docs/concept.md`
  section 13 for when it is.

## 6. Motion (settled)

- **Meaningful content that changes SHOULD move gently rather than jump.** Terry, 2026-11-14
  (localswim swimcoach #0036): "It isn't an edict but a desired goal that anytime we change meaningful
  content that it should be animated rather than time warp. We may find exceptions but going from LIVE
  to STALE? do a fade out/in to draw my eye gently." The reason is where the phone sits: in his
  peripheral vision, which is very sensitive to motion ("it kept us meat sacs alive when we were living
  in caves and sabre tooth tigers wanted to eat us"). A gentle move draws the eye there without
  startling it; a jump either startles or goes unseen. It is a goal, not an edict: a change MAY stay
  instant when there is a reason, and the reason SHOULD be written here.
  - **Motion MUST fire only on a real change.** A poll or a second that changed nothing MUST NOT
    animate or mutate anything (UX-110). Motion is what pulls the eye, so motion without news is a
    false alarm, and like a color that asks for nothing (section 5) it wears out the reflex.
  - **The first render MUST NOT move.** The page's own 0.2 s fade-in covers it (below).
  - **Under `prefers-reduced-motion: reduce` a change lands at once**, with no motion (the last bullet
    of this section).
  - **Direction is context, not part of this rule.** Card #0035 is giving motion a vocabulary for what
    arrives and leaves (sideways means a project did it, vertical means swimcoach did it). A state that
    changes in place, such as the Health box, fades instead.
- **The Health box fades between states** (UX-274, UX-185, UX-275 and UX-235). The old state fades out
  over 0.3 s `ease-in`, then the new one is written and fades in over 0.3 s `ease-out`;
  the warning line under the Status line goes out with the old state and comes in with the new one; and
  the displays ease into or out of their gray over the fade-in's 0.3 s instead of snapping. A new duration in the warning line is
  written in place and does not fade (LIVE carries no age since card #0050). The LIVE dot's breath and its
  step with GO TO KEYBOARD are untouched (concept.md section 3.1). The fade dims the whole box, fill and
  text together, for 0.3 s, so their contrast dips while the state changes; at rest, white on
  `--ok-fill` stays at full opacity as section 5 requires. Terry, 2026-11-14: section 5's full-opacity
  rule applies at rest.
- **The cards glide as the warning line comes and goes** (localswim swimcoach #0088; UX-235). The line
  takes its room from the top of the card area, so the area's top edge and the slots ease to their new
  places and sizes together, over the fade-in's 0.3 s, `ease-in-out`, the glide of a grid that changes
  slot size. The line is uncovered from its top as the cards make room, so no card is drawn over it, and
  none is cut off when the slots fit the area. A glide, an arrival or an exit a poll has already started
  runs on through it without a jump, and a list too long for the area glides from where it is. A new
  duration in the line glides nothing, and turning the iPad refits at once.
- The page appears once, finished: hidden until the first poll has ended and the font file is ready, 3 s at
  most (UX-247), then a single 0.2 s `ease-in` fade of the whole page. Polls MUST NOT fade or flash, with two exceptions: a
  change of the Health box's state and the glide around its warning line (above), and the overview's
  slots arriving and leaving, which move rather than fade (card #0035, ledger UX-177, UX-179 to
  UX-181, UX-190, UX-250 and UX-251, superseding UX-135's 0.3 s fade-in). The fade-in came first, from Terry at the MVP-08 phone check, 2026-11-14: "Let's do a gentle 0.3s ease in
  animation as it was startling when they popped on." Full rules: `docs/concept.md` section 3.4.
- **The breaths are this deep** (UX-267). Both run the same 2 s `ease-in-out` cycle (UX-211). The LIVE dot
  goes from opacity 0.3 at 0.8 of its 8 px to opacity 1 at 1.2 of it, at mid-cycle, and back. GO TO KEYBOARD
  goes from its own red to 18% brighter (`brightness(1.18)`, its words included) and back. Deeper than that,
  a red slot as wide as the screen would be a flashing light at the edge of Terry's sight. Under
  `prefers-reduced-motion: reduce` the dot is solid, at opacity 1, and the slot keeps its own red (UX-075).
- Motion SHOULD be skipped under `prefers-reduced-motion: reduce`.

## 7. Voice

- The phone is "simple, at a glance". A label SHOULD be one or two words.
- US English. Sentence case for messages; capitals only for the two alarm words, **LIVE** and
  **GO TO KEYBOARD**, the other health states, and **GO CODE REVIEW**, the line that counts finished
  milestones (UX-175).
- **On the swimcoach page, an ellipsis is the Unicode glyph U+2026, drawn in Inter.** Terry,
  2026-11-13: "No glyph is best let's use Inter or browser version for that it'll look cleaner", and
  "intent of '...' when talking swimcoach is that Unicode glyph". This covers CSS truncation
  (`text-overflow`, `line-clamp`) and any ellipsis in a label, such as the health box's brief waiting
  state. The glyph is in the vendored Latin subset (General Punctuation), so it renders in Inter, not a
  fallback font.
- **This is a swimcoach exception to Terry's global three-periods rule, and it is narrow.** It covers
  only what the page draws. Source code MUST still not contain the literal character: write `&hellip;`
  in markup and `String.fromCharCode(0x2026)` in JavaScript. (A `\u` escape is not safe here: one
  editing tool already rewrote it into the literal glyph on save.) Docs, commit messages and
  conversation keep three periods.
  When Terry writes "..." about the swimcoach UI, he means the glyph.

## 8. Sizes and shapes (measured)

What the running V1 draws, in CSS px on the iPhone 16 Pro (402 x 874). The iPad shows the same at about 1.09
(UX-220). The [reference renders](../design/v1-reference/README.md) show every one of these, and comparing
with them by eye is the check: no case asserts this table (UX-262, UX-263). "Spacing" is letter spacing. Text
is 16 px at line height 1.35, and weight 400, where a row does not say.

### The frame and the overview

| Part | Values |
|---|---|
| Status line | 52 high: padding 10 top, 14 sides, 8 bottom, around parts 34 high, 8 apart (section 2) |
| Wordmark | 22, weight 700, spacing 0.02em, 8 from the mark |
| Health box | 34 high, radius 7, padding 9 at the sides; its word 13, weight 800, spacing 0.07em, white; an 8 px white dot 6 before the word, at opacity 0.3 whenever the box is not LIVE. Before the first good poll: the ellipsis (section 7) on `--panel2` |
| Bell | A 34 circle with a 1 px border; the icon 18 |
| Warning line | 17, weight 600, radius 12, padding 11 and 14, 1 px border; 2 above it, 14 at the sides, 8 below |
| Display | Padding 13 top, 14 sides, 14 bottom |
| Cards | Radius 18, padding 12 and 18, 10 apart; 12 between the name and the RTR |
| Title line | 24 in a full slot, 20 in a half slot, weight 800, line height 1.12, its box 15.4 below the card's edge in a full slot (UX-170) and 16.1 in a half slot. GO TO KEYBOARD: weight 900, spacing 0.04em |
| Detail blurb | 14, weight 500, line height 1.3, 5 below the title and indented 12, at opacity 0.85; at full opacity on green |
| Card RTR | Weight 900, spacing -0.01em, between 18 and 52: the largest that leaves the clock hand 16 from the card's edge |
| GO CODE REVIEW line | 14, weight 900, spacing 0.04em, line height 1.3, `--text` on `--board`, radius 10, padding 5 and 14, 10 under the slots. It stays at the bottom while a long list scrolls |
| Empty state | 15, `--dim` on `--panel`, 1 px dashed `--line` border, radius 14, padding 18 |
| Dots | A row 32 high, with 10 above the dots and 14 below, or more where the screen's safe area needs it. 8 across, 20 from center to center, `--line`; the active one `--text`. The overview's is a square with radius 2. A departed display's is at opacity 0.4 |
| Off-the-board notice | 15, weight 600, `--text` on `--board`, radius 12, padding 11 and 14, 10 above the display's content. It stays at the top while the display scrolls |
| Desktop column | From 760 of width, except on a tablet (UX-216): 402 x 874, centered, 28 from the top, at least 24 at the sides |

### A project's display

| Part | Values |
|---|---|
| Back link | "&lsaquo; All projects", 15, `--dim`, padding 4 top and 8 bottom |
| Name | 26, weight 700, line height 1.15; it wraps rather than shrinks |
| Hero | RTR 64, weight 900, spacing -0.01em, line height 1, with the clock hand's reach kept free around it: 0.8em above and below, 0.883em to the right. 14 to the label: 13, `--dim`, with the call under it at 20, weight 700, in the state's color |
| Flags | 15, radius 10, padding 9 and 12, 1 px border, 10 above |
| Section headings | 12, weight 600, capitals, spacing 0.08em, `--dim`, 20 above and 8 below; Swimlanes has 28 above, counting the 8 under the bars, and 16 below |
| RTR today | 150 high, 38 free at the right for its labels, 1 px `--line` at the left and the bottom. The line is 3 wide in the state's color; the line at 1.00 is dashed, 4 on and 4 off, `--dim`. Labels 11, 6 to the right of the plot: "1.00" `--dim` and the end value in the state's color, both weight 700; the two times `--faint`, 4 under it |
| Projection tiles | Two columns 8 apart; radius 12, padding 10 and 12, `--panel` with a 1 px `--line` border. Heading 11, capitals, spacing 0.06em, `--dim`; value 22, weight 700, line height 1.2, 2 under the heading; caption 12, `--dim`, 1 under the value |
| Work against time | Label column 44, 12 text, `--dim`; 10 between the columns, 4 between the rows, 8 under the last; bars 12 high, radius 6, on `--panel2`: Work in the state's color, Time `--dim`. Captions 13, `--dim`, their figures `--text` at weight 700 |
| Swimlanes | Rows 15, padding 9 top and 10 bottom, a 1 px `--line` rule under each; swatch 12, radius 3; the count weight 700, the share `--dim`. Bar 8 high, 7 under its row, radius 4, on `--panel2`, indented 22 to line up with the lane's name |
| Lane colors | Ready For Work `--stack-2`, In progress `--dim`, Needs Terry `--bad`; Ready for review as UX-099 to UX-101 |
| 100% bar | 18 high, radius 6, 2 between segments, 12 above |
| Footer | 12, `--faint`, 16 above |

## 9. Sound (settled)

- **The chime is two sine tones** (UX-266): 740 Hz at once, then 990 Hz 0.22 s later, so it rises. Each goes from near
  silence to a gain of 0.25 in 0.02 s, fades exponentially to near silence by 0.2 s, and stops at 0.22 s. The
  whole chime is 0.44 s. When it plays is UX-126 and UX-224.
- Where the browser can vibrate, it also vibrates 200 ms, rests 100 and vibrates 200. Terry's devices cannot (UX-128).
