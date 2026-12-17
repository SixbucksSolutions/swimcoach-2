# Page hooks

The names and mechanisms by which the browser suite (`acceptance/ui/`) and the live suite (`acceptance/live/`)
find things on the page, change them and watch them move. RFC 2119 keywords; the capitals are load-bearing.

- **V2's page MUST provide every hook on this page.** With them and the rest of this contract, the suites
  run on V2 unchanged. The names are V1's, and nothing else about them is a requirement of Terry's.
- **Everything else about the markup is V2's own**: every other class, id, tag and attribute, what is wrapped
  in what, the style sheets, and whether a part is drawn by script or by the server, within
  [Elements that stay](#elements-that-stay). Where a tag, a parent or an order is needed, the table says so;
  where it says nothing, V2 chooses.
- **This page says where a look or a move is read, not what it should be.** That is `ux-ledger.md`. A size or a
  color here only says which element carries it.
- A case MUST NOT use a hook that is not here. `npm run check` checks the names, and a reviewer MUST check the
  rest ([How the list is held](#how-the-list-is-held)).

## Reading the tables

- One hook to a row. `.nm > b` is a `b` that is a **child** of `.nm`; `.page .hero` is a `.hero` **anywhere
  inside** `.page`.
- `x > *` means that the children of `x` are exactly the ones its row names.
- `[name]` is an attribute; the row says what it holds. A hook the row calls a state is there only while the
  state holds.
- Screen parts have the names of `docs/concept.md` section 2. "The overview" is the all-projects display.

**For every hook, whatever its row says:**

- **The suite reads a box or a style from the named element itself.** A fill, a border, a text color, a font
  size, a weight, an opacity and a size MUST be on that element, not on a child, a parent, a shadow or a
  pseudo-element that looks the same.
- **Inside its parent, each hook is the only element its selector finds**, unless the row says how many. A part
  that is not shown MUST NOT be left there hidden, unless the row says it stays.
- **Its text is the words alone**: no white space around them, and no hidden words, such as an SVG `title` or a
  label for screen readers. Those go in `aria-label`.
- **What takes a tap takes it at its center**: nothing lies over it there.

### Elements that stay

- **`#warn` is in the document by `DOMContentLoaded`** (a deferred script MAY make it), and is the same element
  for as long as the page is loaded: the suite starts to watch it then. It MUST be emptied and hidden, never
  taken out.
- **`#pages` is the same element** from the reveal on: the suite listens to its scrolling across polls.
- **`#health i` is there before the first poll's answer is read**: the suite looks at its breath just then.
- **`#health i` and the GO TO KEYBOARD Card keep their breath from poll to poll.** They SHOULD stay the same
  elements; a new one MUST take the breath up where the old one was.
- **A poll that changes nothing on screen replaces nothing**, anywhere.

## The document

| Hook | Marks | The suite needs |
| --- | --- | --- |
| `html.loading` | State: the page is not revealed yet | There in the HTML as served, gone at the reveal, and never back. While it is there `body` has `opacity: 0`. On the phone `html` has no class at all once it is gone |
| `html.tablet` | State: the page is laid out for the iPad | There on the iPad, not on a phone or a laptop. `html` is never wider than the screen, and never scrolls: each display does |
| `meta[name=viewport][content]` | The viewport | On the phone exactly `width=device-width, initial-scale=1, viewport-fit=cover`; on the iPad the value UX-220 gives, with `viewport-fit=cover` |
| `body` | The page | Its `opacity`: the fade at the reveal is a CSS transition on this element, with `transition-duration: 0s` under reduced motion |
| `body > *` | What is on the page | One visible child, `#phone` |
| `body > script` | Scripts | MAY be there; not counted as something on the page |
| `body > style` | Styles | MAY be there; not counted either |
| `#phone` | The column that holds the whole page | Its box: 402 × 874 CSS px, centered, on a laptop; the whole screen on a phone or an iPad. No border and no `box-shadow`. Its text, hidden words included, never has "backlog" or "blocked" |

## The Status line

| Hook | Marks | The suite needs |
| --- | --- | --- |
| `header` | The Status line | One on the page, outside the displays. Its box is the 52 px of the Status line, and its text has no time of day |
| `header > *` | What it holds | Three children, left to right: the mark and wordmark together, the health box, the bell. Each box is 34 px tall on one center line. The bell is 8 px from the health box |
| `header h1` | The mark and wordmark | The text `swimcoach`. Its box wraps the two closely, with the mark inside it: the suite measures the room between its right edge and the health box |
| `#brand` | The mark | A box of its own, 34 px square, which takes a tap. The mark is this element's own CSS `background-image`, not an `img` or an `svg` |
| `h1 .word` | The wordmark | Its `color` is that of "swim", and its `font-size` the wordmark's; takes a tap |
| `.word span` | "coach" in the wordmark | Its `color` |
| `#health` | The health box | Its box, `background-color` and `color`. Its fades run on this element. A tap on it goes nowhere |
| `#health i` | The dot | Its breath and its `opacity` are on this element: 1 when LIVE under reduced motion. Its box is the dot alone, and grows and shrinks with the breath |
| `#health b` | The state's word | Its text is the word alone; its `font-weight` |
| `#health span` | The data's age, which no state shows now | There, and empty |
| `#snd[aria-label]` | The bell, a button | `Alerts on`, `Alerts off`, or `Alerts on, tap anywhere for sound` while sound waits for a tap. It has no text. The disc is its `background-color`, the ring its `border-top-color`, the bell its `color`, and the bell's strength its `opacity` |
| `#snd svg` | The bell's drawing | Its computed `stroke-width`, larger when alerts are on. Script adds it: the suite takes its first appearance as the moment the page's script started |
| `#snd svg path` | The strokes of the drawing | Two when alerts are on, three when they are off |
| `#warn` | The warning line | There in every state. With no warning it has no text and computes `display: none`. Its box has the whole height the line takes; while it glides, what shows of it is cut by `clip-path: inset()` on this element. A tap on it in SIGN IN reloads. Its `background-color`, `border-top-color` and `color` |
| `#warn[style]` | What a glide leaves behind | No `style` attribute once the glide has ended |

## The displays

| Hook | Marks | The suite needs |
| --- | --- | --- |
| `#pages` | The strip of displays | It scrolls sideways, as wide as the screen: display number n is at `scrollLeft` n times its width, exactly. The grayed look of STALE, OFFLINE and SIGN IN is on this element, `opacity: 0.4` and `filter: grayscale(1)`; at rest in LIVE they compute to `1` and `none`. Touches are sent to it. Its box is what cuts off the cards: its top is below the part of the warning line that shows, in every frame of a glide, and its bottom is above the dots. A glide to a display is scrolling, with `scroll` events on the way; under reduced motion it is one jump, with none on the way |
| `#pages[style]` | What a glide leaves behind | No `style` attribute once the glide has ended |
| `#pages > section.page` | One display | A `section`, and the only children of `#pages`. The first is the overview; then one for each milestone, in the server's order. Each is as wide as `#pages` and as tall as the room between the Status line, the warning line and the dots. Each scrolls down by itself: its computed `overflow-y` is exactly `auto`, and all it shows moves with its `scrollTop`. The space under the cards is its `padding-bottom` |
| `section.page[style]` | What a glide leaves behind | No `style` attribute once the glide has ended |
| `.page > h2` | The project's name | Exactly the milestone's title, once on its display. The overview has no `h2`. Its box: the hero's place and the clock hand are measured from it |
| `section.page.departed` | State: its milestone left the board while it was on screen | The dimming is on each of its children but the notice, the `h2` among them, and not on the display: `opacity: 0.4` and `filter: grayscale(1)`, within 0.5 s |
| `.page .gone-note` | The notice on a departed display | Its text is the whole notice. Its `class` is `gone-note` and nothing more |
| `.gone-note button` | The notice as a way back | Takes a tap |
| `#dots` | The row of dots | Outside `#pages`. Its box ends on the screen, starts within 60 px of its bottom, and is in the same place on every display |
| `#dots button` | One dot | One for each display, in the same order; takes a tap and a scripted `click()` |
| `#dots button[aria-label]` | What a screen reader calls the dot | `All projects`, the milestone's title, or `Off the board` once it left |
| `#dots button i` | The dot as painted | The lit one's `background-color` is `--text`, and all the others share another. Its `border-radius` is its shape: exactly `50%` for a milestone, anything else for the overview. Its box is above the home bar |
| `#dots button.gone` | State: the dot of a departed display | The dimming is on its `i`: `opacity: 0.4` |

## The overview

| Hook | Marks | The suite needs |
| --- | --- | --- |
| `.page .cards` | The slot grid | One, while there is a Card. Its box starts where the first Card does: the top of the Card display area |
| `.cards.half` | State: half slots | |
| `--slot` | The height of one slot | Set on the `style` of `.cards`, in px |
| `.cards > .pc` | A Card, GO TO KEYBOARD included | Nothing else has this class, but a leaving Card's copy. Its box, `background-color`, `color`, breath and glide are on this element. It takes a tap. Its text is the Title line, the blurb and the RTR, and nothing more |
| `.pc .nm` | The Title line and the Detail blurb together | Nothing of its own |
| `.nm > *` | What that holds | A `b`, and a `span` when there is a blurb |
| `.nm > b` | The Title line | Its text is the title alone, or `GO TO KEYBOARD`. It is the only `b` on the Card. Its `font-size`, which also glides on this element, and its `font-weight`. It cuts off its own overflow, with `text-overflow: ellipsis`: the suite compares its `scrollWidth` and `clientWidth`. Its box is one line, and starts 18 px from the Card's left edge. No border below it |
| `.nm > span` | The Detail blurb | Not there when there are no words. The only `span` on a Card with no RTR. Its `font-size` and `font-weight`. The 12 px indent is its `padding-left`, and the 5 px under the Title line lie between the two boxes. Its lines are cut with `-webkit-line-clamp`, always set, and its box is as tall as the lines that show: the suite compares its `scrollHeight` and `clientHeight`. No border above it |
| `.pc .rt` | The RTR with its clock hand | Its text is the number alone. Its `font-size` and `font-weight`, and an `opacity` of 1. Its box is in the same place on every Card. Not there when the Card shows no RTR |
| `.pc .pivot` | The point the clock hand turns on | Its box is the last digit's own: the hand's angle is measured from its center, and its right edge is in the same place on every Card |
| `.pc svg` | Any drawing on a Card | The clock hand and nothing else |
| `.pc svg.hand[aria-label]` | The clock hand | `Sharp up`, `Up`, `Flat`, `Down` or `Sharp down`. Not there when no hand is drawn. Its box is the whole 24-unit square the hand is drawn in, centered on the way it points from the last digit. Drawn flat, its inked tip is at 21 of the 24: the suite works out the tip from the box |
| `.page .donebar` | The GO CODE REVIEW line's bar | Its move is on this element. It is at the bottom of the Card display area. Its box starts where the last slot ends when the slots fill the area, and the 10 px above the line are inside it. Its computed `position` is `sticky`. Not there when nothing is finished |
| `.donebar .doneline` | The GO CODE REVIEW line | Its text is the whole line; takes a tap. Its box, `background-color`, `color` and `font-weight` |
| `.ghost` | State: a copy of something that is leaving | On a leaving Card's copy, or on what holds it: one for each thing that leaves. The copy is a `.pc` with its `.nm > b`. Gone when the move ends |
| `.donebar.ghost` | State: the line's copy as it leaves | The same |
| `.page .empty` | The words where there is nothing to show | On the overview with no Card, and on a project display with no timeline yet. Its box. Its text is the sentence alone |

## A project display

| Hook | Marks | The suite needs |
| --- | --- | --- |
| `.page .back` | The way back, `‹ All projects` | The first thing on the display, above the `h2`; on a departed display the notice is above it. Takes a tap |
| `.page h4` | A section's heading | `RTR today`, `Projection`, `Work against time`, `Swimlanes`, for each section there is, in that order |
| `.page .hero` | The hero: the large RTR and its words | One on each project display. Its box: the extra 10 px above a hero with no RTR are outside it |
| `.hero .big` | The large RTR | Its text is the number alone. Its `color` and `font-weight`. Its box has the reach of the clock hand inside it. The last digit is in a box of its own, such as an `inline-block`: the suite reads the hero's text as laid out, where 1.33 reads `1.3 3`. Not there when there is no RTR |
| `.big svg.hand[aria-label]` | Its clock hand | As on a Card. Its box stays inside that of `.big`, and touches neither the `h2` nor `.lab`. The only one in the hero |
| `.hero .lab` | The words beside the RTR | The trend, then the call. Its box is to the right of that of `.big`, and centered on it |
| `.lab b` | The call | Its text is the call alone, on a line of its own. Its `color` is the display's |
| `.page .flag` | A flag under the hero | None when there is nothing to say. Two when both are due, the ask first; between the hero and the first `h4` |
| `.flag.me` | The flag that carries the ask | Its `background-color`, `border-top-color` and `color` |
| `.flag.st` | The flag that says the agent is silent | Its `background-color`, `border-top-color` and `color` |
| `.page .chart` | The RTR today chart | The plot alone, without the times and with the labels outside its box, which is 150 px tall: every height in the chart is measured in it. Its `border-width` on each side, `border-left-color`, computed `height`, and `margin-right`, the labels' room. Not there with fewer than two samples, and neither is `.xax` |
| `.chart polyline[points]` | The line of the day | The only `polyline` in the chart. One `x,y` pair for each sample, with white space between them and none around the comma. The two are numbers in percent of the plot, from its left and its top. Its computed `stroke` is the display's color; `stroke-width`, `stroke-linejoin` and `stroke-linecap` are read too |
| `.chart line[stroke-dasharray][y1]` | The line at 1.00 | The only `line` in the chart: an axis or a grid is drawn another way. Dashed by this attribute, not by a style. `y1` is its height, a bare number in percent from the top. Its computed `stroke` and `stroke-dasharray` |
| `.chart span` | A label of the chart | The only `span`s in it: `1.00`, and the last value when there is room for it. Each box is wholly right of the plot's, centered on the height it names. Its `color`, `font-size` and `font-weight` |
| `.chart span.one` | The label of that line | The text `1.00` |
| `.page .xax` | The ends of the time axis | |
| `.xax span` | One end | Two, the start and then the end, each with its time alone |
| `.page .tiles` | The Projection tiles | |
| `.tiles .tile` | One tile | In the order of `docs/concept.md` section 3.3: four, or one when there is nothing to project |
| `.tile small` | Its label | One in each tile |
| `.tile b` | Its value | One in each tile |
| `.tile span` | Its caption | One in each tile |
| `.tile span > ::text` | The caption's words | One text node, so the suite can measure its last line |
| `.page .meter` | Work against time | One, with every bar in it |
| `.meter label` | A bar's name | `Work` when the milestone has tickets to count, then `Time` |
| `.meter .bar` | A bar | In the same order. The box of this element is the whole |
| `.meter .bar.t` | The hours bar | Only the hours bar has `t`: the suite finds the Work bar as the one without it |
| `.bar i` | The filled part | One in each bar. Its box's width over the bar's is the share; its `background-color` |
| `.meter .cap` | A bar's caption | In the same order |
| `.page .lanes` | Swimlanes | Its text has the lanes that show, and no other |
| `.lanes li` | One lane | In board order |
| `.lanes li .lt` | A lane's words | The name, the count and the share, in that order, and nothing after them |
| `.lt i` | Its swatch | Its `background-color`, the same as that of the lane's bar and of its part of the 100% bar |
| `.lt b` | Its count | |
| `.lt span` | Its share | |
| `.lanes li .lbar` | Its own bar | The box of this element is the whole |
| `.lbar i` | The filled part | Its box's width over the bar's is the share; its `background-color` |
| `.page .stack` | The 100% bar below the lanes | Its box is below that of the last lane |
| `.stack i` | One lane's part of it | One for each lane that shows, in board order, 2 px apart at most. Its box's width is its share; its `background-color` |
| `.page .foot` | The footer | One on each project display, at its end. Its text is one sentence with nothing around it |

## The palette

The suite paints a `color` with `var(...)` to learn what each of these is on the page. The values are in
`docs/brand.md` section 5. Each MUST be set where `body` can read it.

| Hook | Marks |
| --- | --- |
| `--ok` | Good news, as text |
| `--risk` | Needs attention |
| `--bad` | Terry must act, as text |
| `--dim` | Quiet text; an agent that is silent |
| `--line` | Thin lines and axes |
| `--done` | A finished milestone |
| `--text` | Text |

## Events the suite sends

It also taps, clicks, presses keys, scrolls and turns the iPad as a person would, which needs no hook. Many of
its taps are a mouse's click, with no touch event: whatever a tap does MUST NOT wait for one.

| Event | Where | What the page MUST do |
| --- | --- | --- |
| `touchstart` | `#pages` | Take it as a finger going down on the displays. It is a plain `Event` with no `touches`, because WebKit cannot make a `Touch` |
| `touchend` | `#pages` | Take it as the finger lifting, with no `changedTouches` |
| `click` | `#dots button`, `#snd` | It comes alone, with no pointer or touch event before it, with no place, and with `isTrusted` false. On `#dots button`, go to the display, and MUST NOT ask for sound. On `#snd`, act as on a tap, sound included |
| `release` | The stand-in wake lock | Take the lock as gone. It comes as the page leaves view, and after the page's own `release()` |
| `statechange` | The stand-in audio context | Look at the context's `state` again and redraw the bell at once, not on a timer. Set `onstatechange`: only one stand-in has `addEventListener` too. `state` MAY be `interrupted` |
| `visibilitychange` | `document` | Listen on `document`: it does not bubble to `window`. Poll at once when the page is visible, whatever the timer says, unless a poll is open |

A swipe is `touchstart`, a smooth `scrollBy` of `#pages`, then `touchend`: the page MUST come to rest on a
display from where it was scrolled to, and MUST NOT work the direction out from touch points.

## Browser calls the suite replaces

Each is replaced before any script of the page runs. The page MUST make the call it names, through the object
it names, at the time of use: a copy kept from another frame, or another way to the same end, is not seen.

| Replaced | By | What the page MUST do |
| --- | --- | --- |
| `Element.prototype.animate` | A recorder that then calls the real one | Start every scripted move and fade with it, on the element that moves. The keyframes are an array of objects, as below |
| `Response.prototype.json` | A recorder that then calls the real one | Read each poll's answer with it, and act on the answer in the same task |
| `window.AudioContext` | A stand-in with `createOscillator`, `createGain`, `resume`, `state`, `currentTime` and `destination` | Play the chime with one oscillator a tone, the pitch set on its `frequency` before `start()`, and `type` `sine`. Give `start()` and `stop()` times counted from the context's `currentTime`. Connect the oscillator straight to a gain node of its own, and shape the loudness on that node's `gain`, by `value`, `setValueAtTime` or the two ramps: nothing between the two and no other way to set it. No context before the first tap or key, and one for the life of the page. `resume()` is called again at each tap while `state` is not `running`, and its promise MAY never settle |
| `window.webkitAudioContext` | The same stand-in | MAY be used where the other is missing |
| `navigator.vibrate` | A recorder | Call it once for each chime, with the pattern as an array, where it is there |
| `Navigator.prototype.wakeLock` | A stand-in with `request()`, or `undefined` | Ask for the screen lock with `navigator.wakeLock.request()`, and let it go with the lock's `release()`. Look at the value, not at whether the name is there. Ask once, not again while a lock is held. A request MAY be refused |
| `document.hidden` | A getter that says whether the page is in view | Read it, or `document.visibilityState`, each time it matters. The browser itself never hides the page, so nothing else tells |
| `document.visibilityState` | The same | The same |
| `window.sessionStorage` | A getter that throws | Read it where the error is caught, and take the error for no storage |

## Mechanisms

No check can find these in the suite's code by name, so a person who adds or changes one MUST keep this
list by hand.

| Mechanism | What the page MUST do |
| --- | --- |
| Where it is | `GET /` serves the page. Its title is `swimcoach`, with `(n) ` before it while n milestones ask. One case loads the page through a small server of its own on another origin, which passes on `GET` requests and, of the answers' headers, only `Content-Type`: the page and its files MUST be asked for by paths on its own origin, and MUST NOT need another header |
| The poll | Fetch exactly the state path of `api.md`, with no query, on the page's own origin. The suite answers it there, and counts the calls. A sign-in may be a true `302` to a login page on the page's own origin. A poll the page gives up on is aborted, so that the browser reports the request as failed |
| A reload | Load `/` again as a navigation: the suite waits for the `load` event |
| The clock | The suite stops the page's clock and moves it on by hand (Playwright's `clock`). It also jumps it ahead, where each timer that is due fires once: time is measured from the clock, never by counting ticks. Every timer, and every time the page reads, MUST come from `setTimeout`, `setInterval`, `requestAnimationFrame`, `AbortSignal.timeout()`, `Date` or `performance.now()`. Moves, fades and scrolls run on the browser's own time |
| A breath | A CSS animation, not `animate()`, of 2000 ms by 40, `ease-in-out`: on `#health i`, and on the GO TO KEYBOARD Card. The suite knows a breath by those two numbers, and reads `ease-in-out` from the computed `animation-timing-function`. It is the only CSS animation on either element, and once the page is at rest the only animation or transition of any kind. Neither runs when the box does not say LIVE, or under reduced motion. The two have the same `currentTime`, and a good poll sets both back by whole cycles and leaves their keyframes and timing as they were. Its depth is in its keyframes: the dot's `opacity` and its size, by any means that changes its box, and the Card's `filter`, which computes to `none` or to `brightness()` alone. The suite pauses a breath and moves it to a point of its cycle by hand |
| A move | Made with `animate()`, so that the suite can tell it from a breath (a CSS animation) and from a CSS transition. One call for each thing that moves. The duration, the easing and the delay are in the call's second argument, an object with `duration`, `easing` and `delay`: not a bare number, not in the keyframes, and not in a timer |
| A move that waits | Shows its first keyframe until its delay is over (`fill: "backwards"`): a Card still to arrive is out of sight |
| A move that has ended | Leaves nothing behind. `fill` MUST NOT be `forwards` or `both`: the suite waits until `document.getAnimations()` has no scripted one left |
| At rest | `#health`, `#warn` and `#pages` have no animation and no transition of their own, and neither has `body` once the reveal's fade has ended: the suite takes that for the end of every change |
| A fade or a move | A fade has `opacity` in its first keyframe and a move has not: the suite tells the two apart by that. A change that moves nothing on screen makes no call at all, and neither does any change under reduced motion or while the page is out of view |
| A Card's move | On the Card, its copy, or the `.donebar`. `transform` goes from or to `translateX(...)` or `translateY(...)`, and to `none`. A glide that resizes also has `height` in its first and last keyframes: the first in px, and the last the slot's height as it is by then, such as `var(--slot)`, never a fixed number, because the warning line can come or go meanwhile. The `b` of the Title line then has a glide of its own with `fontSize` in px, at the same delay. A glide that only resizes starts from `translateY(0px)`. A project's Card leaves by a `translateX(...)` to the right, and GO TO KEYBOARD by a `translateY(...)` up (UX-179) |
| The cards' glide around the warning line | Starts in the same task as the change of the line's text: the suite looks as soon as `#warn` has changed, and everything MUST still be where it was. The top of `#pages` moves by the room the line takes, the slots change height with it, and each Title line's font size with its slot. The page MUST allow its animations to be paused and moved on by hand |
| A change of the health box | Fades by `animate()` on `#health`, `#warn` and `#pages`, started in that order in one task. Out is `[{ opacity: 1 }, { opacity: 0 }]` and in is the reverse, as numbers. On `#pages` the keyframes hold `opacity` and `filter`, between `1` with `grayscale(0)` and `0.4` with `grayscale(1)`. The new state, the text of `#warn` with it, is written in the listener of the `finish` event of the fade-out on `#health`, and not from the promise `finished`, which comes before the event |
| Reduced motion | Read from `prefers-reduced-motion`, which the suite sets |
| A steady poll | Touch no node: the suite watches the whole document with a `MutationObserver` |
| The reveal's fade | A CSS transition on `body`, and the only one there: `opacity`, `0.2s`, `ease-in` |
| The typeface | Loaded by one `@font-face` rule with `font-display: block`, in a style sheet that `document.styleSheets` can read, from a file ending in `woff2`, `woff`, `ttf` or `otf` or from a `data:` URL, in the page or in a `.css` file. The only `@font-face` rule on the page. `document.fonts.status` is `loaded` at the reveal. The suite holds the file back to see the page reveal without it |
| The home bar's room | `env(safe-area-inset-bottom)`, which the suite reads and the page MUST pad for |

## How the list is held

`acceptance/ui/selftest/hook-names.ts` reads the strings in the code of both suites as text, template strings and
the page script in them included, and collects every `.class`, `#id`, `--property` and `[attribute]`. It runs in
`npm run check`, with no browser. It fails, with the file and line, when:

- a name in the suites is in no table of hooks above;
- a class, an id, a custom property or an attribute in those tables is used by no case.

**What it cannot see, so a reviewer MUST look for it** in every change to a case:

- **Tags, parents and order.** It knows names, not places. `.nm > b`, `header > *`, "the second child" and an
  element's tag pass unseen, and so does a listed name used inside an element the table does not give.
- **Names put together as the case runs**, such as `"." + kind`, and names written without their mark, such as
  `el.id === "health"` or `getElementById("health")`. It does see the name in `classList.contains("loading")` and
  in `getAttribute("style")`.
- **Events** the suite sends, and **browser calls it replaces**. Each MUST have a row in its own table above.
- **What a name's value is expected to be**: the third column of the tables, and everything under
  [Mechanisms](#mechanisms).
- **A name in a sentence**: a string that starts with a capitalized word is taken for a message to a person. A
  name with the form of a file ending, a six-digit color or a command's flag is passed over too.

A case that uses one of these and is missed costs V2 one failed case and one added row here.

**How far the list goes.** An analyzer that followed names through the code of both suites read every case on
2026-12-17, at commit `8d166618a2d6aa3aeaa1fdafc41e1592e1153276` of pull request 116, and found no name, event or
replaced call missing and no row unused. It was then taken out, and is in that commit. What each hook needs was
found by reading the cases, and by a reviewer's tries at a page that follows this list and still fails. So the
list holds what the cases of that day need, and does not prove that nothing else exists: a V2 builder who meets
one more need MUST add it here.
