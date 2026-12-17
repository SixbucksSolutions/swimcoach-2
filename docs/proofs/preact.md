# The Preact proof

RFC 2119 keywords; the capitals are load-bearing.

> **Written 2026-12-17 by the dev lead of localswim #0118, `E2.0-T01-S03: The Preact proof`.** The vision's section 6
> chose Preact with TSX for 2.0's page and asked the first page story to prove it on a small page. This is that proof.
> The spike is in [`spikes/preact-proof/`](../../spikes/preact-proof/) and is thrown away once turn 2's page stories
> have taken what they need from this page.

## The verdict

**Preact can do all three, cleanly.** In WebKit, with the test below passing three runs out of three on each of two
WebKit builds: **build 2388**, the one the browser suite uses and the one that counts, and build 2405. Every number
below is the same on both, except where a rule names each build's own.

1. **A poll whose answer has not changed touches no element.** Ten steady polls, each drawn again by Preact from a new
   object: a `MutationObserver` on the whole document recorded **0** changes, and `animate()` was called **0** times.
2. **Elements keep their identity across polls, and a running breath is neither restarted nor made to jump** by a poll
   that changes something else. Over six such polls the breaths' place in their cycle moved by exactly the time that
   passed: the largest error was **0 ms**.
3. **A card that moves is moved with `element.animate()`, from its old place to its new one, and a card that leaves
   plays its exit before it is removed.** The first keyframe put each moving card where it was to within **0 px**, and
   the leaving card was taken out **304 to 306 ms** after its 300 ms exit started (310 to 315 ms on build 2405), once,
   without ever being moved.

Preact made two things awkward, and WebKit two more. None of them stops the page; each is a rule the page stories MUST
follow, in [What the page stories MUST know](#what-the-page-stories-must-know).

## What was built

- **The tools**: Preact 11.3.0; TypeScript 7.1.2, which checks the TSX with `tsc --noEmit` and nothing else; esbuild
  0.28.2, which bundles it. The spike's `@playwright/test` is pinned to **1.65.1**, the version of `playwright` in 1.0's
  `acceptance/package.json`, whose WebKit 27.2 is **build 2388**: the browser that will judge the page. The proof was
  first run on Playwright 1.66.0 with WebKit 27.2 build 2405, and both are reported. The host has 4 processors.
- **The page** ([`src/app.tsx`](../../spikes/preact-proof/src/app.tsx), [`src/main.tsx`](../../spikes/preact-proof/src/main.tsx)):
  the Status line with `#health i`, and a list of Cards, GO TO KEYBOARD first. It polls `GET /api/2026-12-15/state`
  every 5 s. Both breaths are CSS animations, `2000ms ease-in-out 40`, as `page-hooks.md` ("A breath") and UX-267 give
  them: the dot from opacity 0.3 at scale 0.8 to 1 at 1.2, and GO TO KEYBOARD to `brightness(1.18)`.
- **How a poll is drawn.** The answer is drawn with Preact's top-level `render()`, which is synchronous, in the same task
  that read it. Around that call the page reads every card's place before and after, and moves each card whose place
  changed with `animate()`, in the phases of UX-181: every exit, then one glide, then every arrival. A card that left
  stays in the list, by the same key, as a `.ghost` at its old place, and is taken out in its exit's `finish` event.
  Each good poll then takes the dot's breath back by whole cycles and puts GO TO KEYBOARD on the dot's clock (UX-233).
- **The stub** is the test's `page.route()`, which also serves the page. [`serve.mjs`](../../spikes/preact-proof/serve.mjs)
  serves it on `http://127.0.0.1:8118/` for a look by hand, with an answer that changes every third poll.
- **The test** ([`test/proof.spec.ts`](../../spikes/preact-proof/test/proof.spec.ts)) replaces `Element.prototype.animate`
  with a recorder before the page's script runs, as the browser suite does, and watches the whole document with a
  `MutationObserver`. It holds the page's clock with Playwright's `clock` and sends each 5 s poll by hand; CSS animations
  and `animate()` run on the browser's own time, as `page-hooks.md` ("The clock") says.

## The three proofs

### 1. A steady poll touches nothing

- **Ten polls with the same answer**, each a new object from `structuredClone`, so that Preact compares every node:
  **0** mutation records, **0** `animate()` calls.
- **The observer is shown able to see a change**, so that its silence means something: the next poll changes one Card's
  blurb, and the observer records exactly **1** change, a `characterData` on that blurb's text node, with no element
  written and no `animate()` call.

### 2. Identity and the breath

The page is drawn with GO TO KEYBOARD and four Cards. The test keeps a handle on every Card's element, on `#health i`,
and on both breaths' `CSSAnimation` objects. Then six polls, each sent at a chosen point of the breath's cycle, away
from both ends:

| Poll | What changes |
| --- | --- |
| 1 | Another Card's blurb |
| 2 | GO TO KEYBOARD's own blurb, inside the breathing element |
| 3 | A Card arrives |
| 4 | The Cards below GO TO KEYBOARD change places |
| 5 | A Card leaves |
| 6 | Two leave and one arrives |

After each, every kept element is still the one on the page, and both breaths are the same `CSSAnimation` objects,
running, with timing `2000 x40` and a computed `ease-in-out`. Each breath's `currentTime` moved by exactly the
`document.timeline` time that passed, give or take whole cycles: the largest error over all six runs, three on each
build, was **0 ms**. The polls landed at 399 to 1,512 ms into a cycle, so a restart would have shown as a jump of that size. The two breaths
agreed to under 1 ms after every poll.

**The check is shown able to see a jump.** An earlier version of the page set GO TO KEYBOARD's `currentTime` while its
breath was still pending, and this test caught the jump that caused on the next poll: 24 to 26 ms on build 2388, 10 ms
on build 2405 (rule 3 below).

### 3. Moves with `animate()`, and exits

- **A reorder** (C moves up two places, A and B down one): **3** `animate()` calls, one on each moved Card and none on
  the two that stayed, each on the same element as before the poll. Each is
  `[{ transform: "translateY(<dy>px)" }, { transform: "none" }]` with
  `{ duration: 300, easing: "ease-in-out", delay: 0, fill: "backwards" }`, where `dy` put the Card exactly where it was
  (error **0 px**). Held at 150 ms, each Card was between its two places (C at 196 px on its way from 268 to 124; A at
  160 on its way from 124 to 196; B at 232 on its way from 196 to 268). Once ended, no scripted animation and no
  `style` attribute was left. Preact made the reorder with one move of one element (two `childList` records).
- **An exit** (B leaves): straight after the poll, B is the same element, still in the document, with class
  `pc ghost`, at its old place. Its exit is `[{ transform: "none" }, { transform: "translateX(390px)" }]`, off the right
  edge of the 402 px screen, `ease-in` over 300 ms. C and D wait 300 ms (`fill: "backwards"`) and then glide up into the
  gap, landing where B and C were. B was taken out after its exit had finished: **306, 304 and 306 ms** after the exit
  started in the three runs on build 2388, and 314, 310 and 315 ms on build 2405, with one removal record, so Preact never moved it.
- **A poll that lands during an exit**, with another change, leaves the ghost and its exit as they were: same element,
  same place, still paused at 150 ms where the test held it. Let go, the exit ends and the ghost goes.
- **A GO TO KEYBOARD that leaves keeps breathing through its exit**, with the same `CSSAnimation` and no restart: at
  the start of its exit, and again with the exit held at 150 ms while the breath ran on for 300 ms, when the breath had
  moved by exactly the time that passed.

## What the page stories MUST know

1. **Keys match only within one array (Preact).** A ghost MUST be in the same array as the Cards, with its old key. In
   a second array beside the first, `{cards}{ghosts}`, Preact took the leaving Card out and made a new element for the
   ghost, so the exit played on a copy that was never on screen. The test caught it.
2. **WebKit starts a CSS animation again when its element is moved in the document.** Measured on both builds: GO TO
   KEYBOARD moved with `insertBefore` got a new `CSSAnimation` whose `currentTime` went from 719 to 725 ms back to 0 on
   build 2388, and from 717 to 718 ms back to 0 on build 2405. Preact moves elements to make a keyed reorder, so a
   breathing element MUST NOT be the one it moves. GO TO KEYBOARD is always first, and Preact left the first child in
   place in both reorders tried: 3a, and step 4 of test 2. That is two cases, not a property of Preact's diff, so the
   page stories' own cases MUST keep checking it. A ghost MUST keep its old place in the array: put at the end, it was
   moved there, which would restart a leaving GO TO KEYBOARD's breath. `page-hooks.md` already asks that a new
   breathing element take the breath up where the old one was; setting its `startTime` from the dot's, as rule 3 says,
   would do that, but the spike did not try it on a moved element.
3. **Set a breath's `startTime`, never its `currentTime`, to put it on the dot's clock (WebKit).** A CSS animation that
   was made in the same task is still pending. WebKit took a `currentTime` set on it, then settled it a frame later
   off, so the next poll's step made it jump: 24 to 26 ms in three runs on build 2388, measured again with the
   `currentTime` sync put back for that purpose, and 10 ms on build 2405. A `startTime` set on it settles it at once,
   before any paint.
4. **A poll's answer SHOULD be drawn with `render()` from the poll's own code, not through component state.**
   `render()` is synchronous, so the places before and after can be read around it in one task, which the move needs and
   which `page-hooks.md` asks of the glide around the warning line ("Starts in the same task as the change of the line's
   text"). `setState` and hooks draw later, on Preact's own schedule; the spike did not use them, and reading places
   around them would need `getSnapshotBeforeUpdate` or a layout effect.

**A note, not a rule, because it was not measured:** the spike takes a ghost out in its exit's `finish` event, which Web
Animations sends before the frame is painted, so that the ghost does not show back at its old place for a frame. The
ghost is drawn by Preact, and a second `render()` without it takes it out.

## What the spike did not try

The spike proves the three things the card asks and nothing more. Not tried: reduced motion, the page out of view, the
Health box's fades, the glide around the warning line, the glide that resizes slots and Title lines, the iPad, and a
second change of places while a glide is still running (the spike reads places with the moves in them). Those are the
page stories' own cases in turns 2 and 3.

**The spike moves GO TO KEYBOARD sideways, like a project's Card, and 1.0 does not.** 1.0 drops it in from above and
takes it away upward, with `translateY(...)` (UX-179; `page-hooks.md`, "A Card's move"). A page story MUST NOT copy the
spike's sideways move for GO TO KEYBOARD.

## How it was run

From `spikes/preact-proof/`, after `npm ci` and `npx playwright install webkit`:

```bash
npm test
```

That runs `tsc --noEmit`, builds with esbuild, and runs the test under `flock /tmp/swimcoach-webkit.lock`. It ran three
times in a row from a clean build on each build of WebKit on 2026-12-17, and passed 7 of 7 every time:

| Playwright | WebKit | When | Result |
| --- | --- | --- | --- |
| 1.65.1, the suite's | 27.2, build 2388 | 5:51pm EST | 7 of 7, three times, in 13.7 to 14.0 s |
| 1.65.1, the suite's | 27.2, build 2388 | 5:46pm EST | 7 of 7, three times, in 13.1 to 13.8 s |
| 1.66.0 | 27.2, build 2405 | 5:43pm EST | 7 of 7, three times, in 13.2 to 13.6 s |

The 5:51pm runs are of the test as it stands. The earlier ones are of the same test before 3d also looked at the breath
with the exit held at 150 ms; the numbers in this page are from them, and the 5:51pm runs passed the same checks.

**Earlier runs failed, and each failure is in this page.** The ghost in a second array (rule 1) and the pending breath
(rule 3) failed the test before they were fixed. A first set of three runs then failed once, in run 2: the breath test
waited a random time before each poll, one poll landed 52 ms into a cycle, and the test's own guard, which wants the
breath mid-cycle so a restart would show, failed. Identity and phase held in that run. The test now sends each poll at
a chosen point of the cycle, and the three runs on build 2405 above are the next three. All of this was on build 2405.

**Sizes**: the spike's script is 13,851 bytes minified and 5,967 gzipped, of which Preact is 5,047.
