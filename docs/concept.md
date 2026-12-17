# swimcoach: concept and knowledge transfer

Knowledge transfer written 2026-11-13 by the Claude chat that designed swimcoach with Terry (the
"Architecture chat"), for the chat that builds it in this repo. Everything here comes from that one
conversation. It was brought into the repo with file paths updated and a screenshots section added
(section 0.1). When it was written, nothing had been built.

> **Update 2026-11-14:** the MVP is now built and shipped (see `docs/planning/RESUME.md` and
> `docs/qualification/README.md`). **Naming:** in this document's older text, lowercase "v1" (this
> header, sections 10, 12 and 13, "Out of scope for v1") means what became the MVP. Capital "V1" now
> means the semi-stable version that follows the MVP and extends its code, and "V2" the greenfield
> rewrite (section 14). Since 2026-12-17 V1 is also called version 1.0 and V2 version 2.0 (localswim #0105).

## 0. Read this first: what exists and what does not

- **A working prototype exists.** Its complete source is in [`reference/prototype/`](../reference/prototype/).
  Terry called this earlier work a "super prototype" and chose to start fresh, so treat it as a
  reference implementation and a spec you can run, not as code you must keep.
- **How far it was tested:** only in a Linux cloud sandbox, with sample data from `demo.py`, viewed in
  headless Chrome at iPhone 16 size. It has never run on Windows, on the QNAP, in Docker, on a real
  iPhone, or with a real monitoring agent. The swipe gesture was never tried with a finger.
- **Reference files** (all current, none superseded):

| File | What it is |
|---|---|
| `reference/prototype/server.py` | Whole back end: API, SQLite, trend, projection and chance math |
| `reference/prototype/static/index.html` | Whole front end; the source of every display |
| `reference/prototype/demo.py` | Sample data: five projects, one per card state |
| `reference/prototype/AGENT_PROMPT.md` | Text for each monitoring agent's scheduled task |
| `reference/prototype/Dockerfile`, `docker-compose.yml` | Container setup for the QNAP (never built) |
| `reference/prototype/render-displays.py` | Renders every display to PNG; this is the "mockup source" |
| `reference/prototype/README.md` | The prototype's own README |

- **There are no static mockups, diagrams, SVGs or Mermaid files.** Every picture Terry saw was a
  screenshot of the real page running on demo data. The screenshots below were made the same way.
- **Earlier designs were overwritten** as the page evolved; their source was not kept. Section 9
  describes them so nobody rebuilds a rejected idea.

### 0.1 Screenshots

Rendered 2026-11-13 from the prototype on `demo.py` data: headless Chrome, 393 × 760 CSS px at 3×
(1179 px wide, iPhone 16 native), stamped at 300 DPI. To regenerate, run `server.py`, then `demo.py`,
then `render-displays.py docs/img`.

| Display 1: all projects | Project display (top) | Project display (bottom) | Header OFFLINE state |
|---|---|---|---|
| ![All projects](img/display-1-all-projects.png) | ![FGA T04 top](img/display-project-FGA-T04-top.png) | ![FGA T04 bottom](img/display-project-FGA-T04-bottom.png) | ![Offline](img/state-offline.png) |

Every project display is in [`img/`](img/), top and bottom, one per card state in the demo:

| Demo project | Card state |
|---|---|
| auth-refresh | Gray: too early to call |
| docs-site | Yellow: toss-up, RTR 1.00 but slowing |
| FGA T04 | Green: on time, with "1 blocked" (the prototype showed this note; v1 no longer does) |
| mobile-onboarding | Yellow: toss-up, RTR under 0.8 but climbing |
| search-index | Red: a ticket in Needs Terry, with GO TO KEYBOARD |

## 1. The problem and how Terry works today

- Terry runs several agent-based software projects at once. Each agent-based dev system has one
  **monitoring agent**; today that is one on Codex and one on Claude Code.
- Worker agents record status on **localswim**, a Trello-like swimlane board Terry is building
  (https://github.com/localswim/localswim/, Go service plus CLI plus a web UI only Terry uses). Agents
  update it through its CLI.
- Work is planned in **time blocks**: a chunk of tickets with a wall-clock allocation, for example
  "FGA T04", 4.0 hours.
- Every 10 minutes each monitoring agent runs a scheduled task. It pulls stats with the localswim CLI,
  reads the chats of the worker agents it monitors, and posts a summary to its own chat ("chatops").
  Terry keeps that chat open on his phone. A real post:
- **swimcoach does not keep this shape.** Terry, 2026-11-13: there is no swimcoach agent and no
  monitoring agent in the swimcoach design. Each project's own agent, the one moving the cards, reports
  its milestone straight to swimcoach with the swimcoach CLI (section 6.1). The monitoring agents
  above are how Terry works without swimcoach, and the prototype's design; calling the reporter "the
  swimcoach agent" is the old mental model.

```
2026-11-11 10:29pm
Needed at keyboard: *NO*
FGA T04
* RFR / Time: 1.23 (57% / 46%)
* Tickets: 7
   * Ready for Work: 2 (29%)
   * In Progress: 1 (14%)
   * Ready for Review: 4 (57%)
* Time: 1.8 / 4.0 hrs (46%)
[Project 2+]
```

- **What he wants:** a page on his iPhone 16 Pro, 402 × 874 CSS px (sometimes a tablet), propped up while he plays video
  games on the couch, that answers at a glance "is everything still moving, and who is on the
  strugglebus". His words for the two reactions he wants: "awesome all are green, back to video game!"
  and "FGA project just popped yellow, needs investigation, why is it struggling?"
- **Color is the product** (Terry, 2026-12-13, on the iPad at UX-220's scale): the text is "perfectly
  readable, but honestly the color matters more than the text. The amount of signal from color alone
  is 85% of what I wanted from this project". RFC 2119 keywords; the capitals are load-bearing. A
  design choice that trades text for color the eye can read from across the room SHOULD go to color,
  and a change MUST NOT make a card's color harder to read at a glance to fit more text.
- Terry says he is not good at UI/UX and wants concepts turned into good design for him. He likes
  detail but asked to be held to simplicity on the phone.
- The project description calls it "a mobile-first monitoring and alerting solution".

## 2. Vocabulary

- **RFR:** the Ready for review swimlane. Work the agents have finished; only Terry's review remains.
- **Work completed / finished:** Terry, 2026-11-13: "work completed" means "how close to a code review
  am I?" It counts cards in Ready For Review (plus Completed, which is 0 in practice: cards reach
  Completed only when Terry closes the milestone, after the agent has stopped tracking it).
- **RTR:** Terry's name for the RFR / Time ratio. `RTR = (share of the block's tickets that are
  finished) / (share of the time block used)`. 1.0 means work is exactly keeping pace with the clock.
  FGA example: 4 of 7 tickets (57%) over 1.85 of 4.0 hours (46%) gives 1.24. Tickets waiting on Terry
  are left out of it (section 4.1).
- **Time block:** the time allocated to a chunk of work. V1 counts it in active hours, as `cap_hours`
  (section 4).
- **The call:** the dashboard's verdict on whether the work lands at or before the end of the block.
- **Strugglebus:** Terry's word for a project in trouble.

**Screen parts** (agreed 2026-11-13, after one word meant two places and a padding request landed in the
wrong one). Use these names in docs, code comments and conversation:

| Name | What it is |
|---|---|
| **Status line** | The bar at the top of every display: mark, wordmark, the health box, bell |
| **Health box** | The LIVE / STALE / OFFLINE / SIGN IN box inside the status line |
| **Card display area** | Everything below the status line on the overview: the slot grid |
| **Card** | One project in the card display area, or the GO TO KEYBOARD slot |
| **Title line** | A card's first line: the project name, or GO TO KEYBOARD |
| **Detail blurb** | The one or two smaller, indented lines under the title line: the card's reason, or the red projects' names on GO TO KEYBOARD. Never the ask |

## 3. The concept: displays

The site is a horizontal row of full-screen displays. Swipe left and right; dots at the bottom show
position (the first dot is square). Tapping a project card jumps to that project's display.

### 3.1 Status line (on every display)

Called the "header" in earlier text and in the prototype; section 2 has the agreed name.

- **Layout, left to right:** mark and wordmark alone on the left; then, locked together on the right,
  the **health box** and the alerts bell, 8 px apart (UX-192).
- **Mark and wordmark (Terry, 2026-11-15, card #0048).** The mark is 34 px, the bell's height, and the
  wordmark 22 px, so the Status line stays 52 px tall and the Card display area keeps its height
  (UX-199, now UX-209). 22 px was sized to keep 35 px from an all-done board's "LIVE 12h 05m"; since
  LIVE lost its age (#0050) the widest everyday box is OFFLINE, with room to spare. A tap on either
  goes back to the overview from any project display, as "All projects" does; on the overview it does
  nothing (UX-200).
- **One height (Terry, 2026-11-15, card #0049).** The mark and wordmark, the health box and the bell
  are each 34 px tall on one center line, so the Status line looks intentional rather than assembled
  (UX-201). The health box grew from about 27.6 px to 34 px in height only; its width, and so the
  wordmark's room, did not change, and the card display area did not move (UX-202).
- **No clock (Terry, 2026-11-15, card #0046).** The Status line MUST NOT show a clock: the iPhone's
  own status bar already shows the time, so ours was redundant (UX-193). Until then the clock sat left
  of the health box, for the reason below, which is kept as history.
- **Why the clock stayed to the left of the health box (superseded).** Terry, 2026-11-13: the old order, "LIVE
  2:25 PM", read as a caption, live as of 2:25, so the clock looked like a data timestamp: "wait shit
  is 2:25 still live? is that stale?" With the clock first, "2:25pm LIVE" reads as two facts: "it's
  2:25pm and yes that *is* what time it is and yes that is LIVE data." The order was not to be swapped
  back. Data age, when it matters, lived in the health box ("LIVE 7m") and the warning line, never in a
  clock beside the word LIVE; since card #0050 only the warning line carries it.
- **Every time on the page: `H:mm` with lowercase am/pm and no space**, 12-hour, for example
  "1:32am" and "12:47pm". One formatter, `fmtTime()`, serves the chart ends and the footers so they
  cannot disagree (UX-194).
- **The health box shows its word alone, in every state** (Terry, 2026-11-15, card #0050: "remove
  time from LIVE"; UX-203). LIVE says the page is reaching the board; how old the data is, is the
  warning line's job under STALE and OFFLINE. Until #0050 LIVE carried the newest report's age ("LIVE
  7m"). STALE and OFFLINE always showed just the word: "OFFLINE 1h 05m" beside a "12:47pm" clock
  overflowed the status line at 402 px. Every state keeps at least 35 px from the wordmark (UX-195,
  UX-209).
- **Health box.** This was a firm requirement: "nothing sucks worse than a dashboard that says all good
  in the hood but it's because it stopped updating yesterday."

| State | When | Look |
|---|---|---|
| LIVE | The page had a 200 from the state endpoint within the last 75 s, and STALE does not apply. This includes an empty board and a board where every project is done | Bold white "LIVE" on dark green, breathing dot, no age |
| STALE | Polls work, but no agent has reported for over 25 min while some project is unfinished | Dark orange box, warning text, all displays grayed to 40% |
| OFFLINE | 75 s have passed without a poll getting a 200 | Dark red box, warning text, all displays grayed |
| SIGN IN | A poll was refused by Access (redirect, 401 or 403) after the page's one reload | OFFLINE's dark red box, warning text, all displays grayed |

- **An open page reloads itself when the API date moves** (localswim #0089; UX-236). RFC 2119 keywords;
  the capitals are load-bearing.
  - **Why:** a release that moves the API date retires the old one, which then answers 404
    (`contract/api.md`, Versioning). A page already open asks for the old date, so until #0089 it showed
    OFFLINE until Terry closed and reopened it.
  - **The rule:** when a poll gets a 404, the page MUST reload once, which fetches the page that knows
    the new date. It MUST NOT loop: at most one such reload in 5 minutes per tab, recorded apart from the
    sign-in reload. Past that, or with no session storage, a 404 is a failed poll: 75 s of them is
    OFFLINE, and they MUST NOT show SIGN IN; a SIGN IN already showing stays until the next good poll or
    reload, as it does through any failed poll. Only a 404 does this; every other error stays a failed poll.
  - **The cost:** the browser gives a reloaded page no sound until a tap, so the bell is dimmed after the
    reload and a new needs-you item is silent until then (UX-223, UX-224). While the 404s go on, the
    reloaded page has no old board to gray out: it waits, empty, and then reads OFFLINE. A reload opens the
    page on the overview, so a project display being read is left, as the sign-in reload already does.
  - **It helps only later date moves.** The page that reloads is the one already open, so this version
    has to be live, and Terry's page reopened on it, before a date moves.
- **An empty board is live data, and the health box MUST say so.** Terry, 2026-11-14, at the MVP-08
  phone check: "stay live with a breather if we have had a 200 response within 30 seconds. I want to
  know the empty list IS the live data." The neutral IDLE and NO DATA states are retired: an empty or
  all-done board with working polls reads LIVE with the breathing dot, and the "No reports yet today."
  line, or "Nothing running." above the GO CODE REVIEW line (UX-175, UX-176), says the rest. STALE still
  wins while any project is unfinished, because a silent agent is the "all good in the hood" failure this
  box exists to catch.
- **The page polls every 5 seconds** (Terry, 2026-12-16, localswim swimcoach #0087: "Push goes V2,
  let's do 5 second poll in V1"; UX-232; section 8, item 14). It polled every 10 seconds until
  2026-11-14, then every 30 (Terry, 2026-11-14: project agents report "no more often than once every
  five minutes", so "we can lower web client poll to every 30 seconds"; UX-156), then every 20 from
  2026-11-15 (#0047; UX-196, UX-230). His "within 30 seconds" above was said at the 10 s poll, when
  30 s was three polls; the rule kept was three polls (60 s at the 20 s poll, UX-158, UX-159) until
  Terry set it outright on 2026-11-15 (card #0050): "As long as we've had one successful poll in last
  75 seconds, we are live." His reason: it "gives time for two tries with buffer for status polls". The
  75 s did not change with the 5 s poll: LIVE holds however many polls fail inside them, and OFFLINE
  starts at 75 s (UX-234, UX-205). A poll still times out after 8 s, and while one is in flight the
  page starts no other, so a board that hangs is asked every 10 s. He kept STALE on 2026-11-15: a
  silent agent on an unfinished board still turns the box orange.

- **The dot breathes whenever the box says LIVE** (Terry, 2026-11-15, card #0051: "Dot must be
  breathing whenever LIVE is up and 75 s is fine"). The breathing animation runs a fixed 80 seconds (40
  cycles of 2 s), and each successful poll restarts it at the same point of its first cycle (UX-233),
  so 78 to 80 s are left. That outlasts the 75 s LIVE window, the 1 s tick that turns the box OFFLINE
  and its 0.3 s fade. If the page's script freezes, the dot stops by itself 3 to 5 s after its LIVE
  window would have ended. A plain infinite animation would
  keep a dead page looking alive. Until #0051 the breath ran 30 s (15 cycles; 16 s at the 10 s poll,
  40 s at the 30 s poll, UX-197), so the box could read LIVE over a still dot.
- **A good poll never makes the breath jump** (2026-12-16, card #0087; UX-233). Until then a good poll
  set the breath back to its first frame (UX-210). A 20 s poll landed between two breaths, so that did
  not show; a 5 s poll lands at the brightest point and would snap the dot dim every time. So the
  restart keeps the breath's place in its cycle, for the dot and GO TO KEYBOARD together.
- **A change of health box state fades** (Terry, 2026-11-14, localswim swimcoach #0036: "going from
  LIVE to STALE? do a fade out/in to draw my eye gently"; UX-274, UX-185, UX-275 and
  UX-235). The old state and its warning line fade out over 0.3 s, then the new ones fade in over 0.3 s
  while the displays ease into or out of their gray. A steady poll, the first render and reduced motion move
  nothing. The rule and its reason are in `docs/brand.md` section 6.
- **The overview's cards glide to make room for the warning line**, and back when it goes, over the same
  0.3 s in which the new state fades in (localswim swimcoach #0088; UX-235). Until then they jumped. They
  land at once on the first render, under reduced motion, while the page is hidden, and while a project
  display is on screen.
- The page polls `GET /api/2026-12-15/state` every 5 seconds.
- **Alerts button:** when on, a new needs-you item plays a two-tone chime and calls `navigator.vibrate`.
  The page also jumps to the all-projects display. iOS Safari has no vibration API, so on the iPhone
  and the iPad it is chime only.
- **Alerts start on** (Terry, 2026-12-14, card #0075: "it's very rare if ever that I'd run the
  swimcoach app and not want audio alerts on"; UX-222 to UX-224). RFC 2119 keywords; the capitals are
  load-bearing.
  - **The browser plays no sound until the viewer has tapped the page**, in the home-screen app too;
    WebKit offers a page no way around it. So the first tap or key press anywhere unlocks sound
    (UX-223), and until then a new needs-you item still jumps to the all-projects display, silently.
  - **The bell says which it is** (UX-224): the on bell at half strength while sound waits for that
    tap, at full strength once a chime can be heard. iOS can stop the audio system when the app leaves
    the screen; the bell dims again and the next tap brings it back.
  - **A tap on the dimmed bell MUST bring it to full on, with a chime to confirm, and MUST NOT turn
    alerts off** (Terry: "it would annoy tf out of me to try to bring bell full on and tapping it
    turns it off"). A tap on the full-strength bell turns alerts off; so does a tap on a bell
    still dimmed 1.5 s after the tap that first asked for sound, when the browser cannot give sound at all.
  - **The choice is not stored**: alerts are on again each time the page opens.

### 3.2 Display 1: all projects ("ruthlessly minimalist")

- **A 3/6 slot grid for the MVP** (Terry, 2026-11-14, at the phone check; UX-141 to UX-144). Terry:
  "For MVP let's just lock at 3/6 slots rather than 4/8. three is plenty and we can revisit at V1+."
  The overview has three equal slots, or six half-height slots once there are four or more things to
  show; more than six scroll. Why: on his iPhone the home-screen app gives the cards about 625 px, not
  the mock's full screen, and seven demo cards under the 4/8 grid spilled past the bottom. Six half
  slots need at least 551 px. The 4/8 grid below is kept as the record of the earlier decision; it is
  superseded for the MVP and MAY return at V1 or later.
- **3/6 stays for V1** (Terry, 2026-11-14, taking the V1 agent's recommendation). Terry runs **at most
  three projects at once**: "it's hard to use swimcoach ... when three projects are running
  simultaneously because the 'Needs Terry' ping rate skyrockets, so three is most I can see juggling at
  once for the time being." Red projects collapse into the one GO TO KEYBOARD slot, so three projects
  fill at most three slots, all full slots with two blurb lines. The home-screen fix (UX-172) grew the
  card area from about 609 px to about 671 px, re-measured: eight half slots still need 738 px, so 4/8
  does not fit; seven would (644.5 px), but buys room for a fourth project Terry does not run.
  Finished milestones cannot push the overview into half slots: they take no slot, and are counted on the
  GO CODE REVIEW line until their agent sends `stop` (UX-173, UX-175; localswim #0034).
- **On the iPad the grid is 4/9, and the page is the phone's design at 1.09** (Terry, 2026-12-13,
  localswim #0073; UX-219 to UX-221, superseding the 4/8 grid at 1.19 below). Terry wanted to watch
  more work in parallel. A 13 inch iPad Air would have added one half row at the same size for $799,
  and two columns there did not feel like good UX to him; shrinking the scale on the 11 inch gives the
  same extra row for free. Shown a render of the tightest overview (below) at 1.09 with nine half
  slots beside 1.19 with eight, he chose "Yes, ship 1.09": 1.09 is the largest scale to two decimals at
  which nine fit with at least 4 px to spare (4.5 px measured). The Air now lays the page out at
  752 × 1082 CSS px (about 1082 × 752 turned sideways), and everything is about 8% smaller than at
  1.19. Every other rule of the 1.19 decision that follows holds unchanged.
- **A phone turned sideways is not designed, and V2 is not held to what V1 does there** (localswim #0099, audit
  finding D3). V1 takes it for a laptop, because it is more than 760 px wide, and draws the centered
  402 × 874 column, which has to be scrolled. Terry uses the phone upright. A sideways iPad is different: it MUST
  still work (UX-221).
- **On the iPad the grid was 4/8, and the page the phone's design at 1.19** (Terry, 2026-12-01,
  localswim #0069; UX-214 to UX-218; the scale, the half-slot count and the sizes superseded by the
  entry above). Terry's primary display is now his iPad Air 11 inch (M2) in
  portrait, 820 × 1180 CSS px, opened from the home screen; the iPhone 16 Pro stays supported. He chose
  portrait, and on the grid: "6 cards is readable, I think 8 would work". The overview there has four
  equal slots, or eight half-height slots once there are five or more things to show; more than eight
  scroll, and the content minimums stay 101.7 px full and 83.5 px half. On the iPad the page is the
  phone's approved design scaled up in proportion: at start-up the page rewrites its viewport meta so
  it lays itself out at the screen's shorter side divided by the scale and the browser shows it at that
  scale. Terry first checked a render at 4/3 (1.33x) by eye, but at 4/3 the tightest overview (the
  STALE warning line, the GO CODE REVIEW line, GO TO KEYBOARD and seven more slots, in the home-screen
  app) scrolls by about 92 px. His call: "Shrink to fit all 8". So the scale is 1.19, the largest to two
  decimals at which that state fits with at least 4 px to spare (11 px measured; 1.20 leaves 2): the
  Air lays the page out at 689 × 991 CSS px. Every phone rule holds unchanged at that size. The page
  tells the iPad apart by a coarse pointer and a screen whose shorter side is at least 760 CSS px, and
  marks it with the `tablet` class on `<html>`; a laptop browser has a fine pointer and keeps its
  centered 402 × 874 column. On the iPad the screen wake lock has no 30-minute cap, because its LCD
  cannot burn in; the phone keeps its cap for its OLED (UX-213). Landscape is not designed: turned
  sideways the iPad keeps the same full-screen layout and scale (about 991 × 689), and the slots scroll.
- **A 4/8 slot grid (superseded for the MVP by the 3/6 grid above).** Terry, 2026-11-13. The overview has
  four equal slots, or eight half-height slots once there are five or more things to show. Slot height comes
  from the screen height, so eight half slots fill exactly the space of four full ones; it never drops below
  the height a card's content needs, so more than eight slots scroll instead of squeezing. Measured at
  402 × 874 under that grid: full slots 185.5 px, half slots 87.8 px. **What V1 keeps of it:** slot height comes
  from the measured card display area, a third or a sixth of it on the phone and a quarter or a ninth on the
  iPad, less the 10 px gaps, and never below the content minimum (UX-141, UX-142, UX-144, UX-219). Every
  slot on a screen is the same height.
- **GO TO KEYBOARD takes a slot, only when needed.** When any project needs Terry, red projects leave
  the list and become one slot in row one: red, breathing, the title GO TO KEYBOARD, and the red
  projects' names as its detail line ("..." if they do not all fit). Tap goes to the first one. The
  remaining cards keep their order below it, even if a project between them went red. **No space is
  reserved for it:** with nothing red, row one is the first card, green, yellow or gray. The breathing red is
  confirmed: Terry, "chefs kiss to draw my eye." Each red project's own display still shows its full ask.
- **GO TO KEYBOARD breathes in step with the LIVE dot.** Terry, 2026-11-13. Same 2 s `ease-in-out` cycle
  peaking together, same 40 cycles (UX-211; 8 at the 10 s poll, 20 at the 30 s poll, 15 until card
  #0051), restarted by the same successful poll at the same point of the cycle, even while a finger on
  the displays holds that poll's paint back (UX-233), and only while the health box says LIVE.
  So a frozen or stale page stops both at once rather than leaving the red slot looking alive
  (the dead-page tell in section 3.1). Measured: both animations read the same time to the millisecond
  after load, between polls and after a poll, both stop when OFFLINE and both restart together.
- **One card per tracked milestone that is neither red nor done.** Red ones are in the GO TO KEYBOARD slot, and
  done ones are counted on the GO CODE REVIEW line, one slate bar above the page dots, "GO CODE REVIEW · 2",
  whose tap opens the first of them (UX-173, UX-175). A card has a solid background color, the project and
  milestone name, RTR and trend arrow; the table below says what each state leaves out. Fixed
  alphabetical order so a card never changes position; a color change in a known spot is the signal.
- **The trend arrow is a clock hand.** Terry's idea, 2026-11-13. The RTR's final digit is the clock's
  center, and the arrow sits around it at the hour its trend points to: strong up at 12, up at 1:30,
  flat at 3, down at 4:30, hard down at 6. The arrow both sits at the hour and points at it. Every card
  reserves the same room on the right, so the numbers line up whichever way a hand points. Tested at
  402 px: the hand stays at least 16 px from the card's edge even with six cards on screen (UX-146).
  Terry: "that worked _way_ better than I hoped."
- **Why: position carries the trend before the eye reads the arrow.** Terry: beside the number, the
  arrow "was visually blurring with the numerical value ... I had to 'work harder' to process the arrow
  direction. By moving it I get faster data at a glance." Up arrows now sit above the number and down
  arrows below it, so where the arrow is says up, flat or down without parsing its shape. **The arrow
  MUST NOT move back beside the number** on the overview cards.
- **The RTR and its hand are the second tier, after card color, and take the card's spare height.**
  Terry, 2026-11-13: they are "the _truly valuable_ second tier data beyond card color", and the size
  MUST NOT crowd the card edges ("don't crowd the edges just use more dead space"). The number is weight
  900 and scales with the card's height through a container query: the largest size that keeps the hand
  16 px from the card edge, between 18 px and 52 px. Measured at 402 × 874 under the 3/6 grid: 52 px in a
  full slot (hand about 56 px from the edge), about 33.4 px in a half slot (hand at least 16 px from the
  edge; UX-145, UX-146). A fixed 36 px had left 5 px. An earlier version of the formula forgot the card's
  12 px padding and claimed 16 px while leaving more; it was corrected when the half slots exposed it.
- **The card's two side margins MUST match.** Terry, 2026-11-13: unequal padding "triggers the eye". The
  inked tip of a 3 o'clock hand sits exactly the card's 18 px padding from the right edge, mirroring the
  18 px in front of the project name. Measured at the ink level, it is 18.0 px on both sides at 44 px and
  at 28 px. Before, the tip was 25.3 px in. The number and hand sit in the same place on every card,
  whatever the direction, so the 12 and 6 o'clock hands sit a little in from that edge.
- **The name sits top-left on one line; the status below it gets two lines in a full slot.** Terry,
  2026-11-13: "Rather get two lines of smaller status than '...' as the '...' defeats the purpose of the
  detail update." The status is 14 px, weight 500; the RTR block stays centered on the right. The title line's box
  starts 15.4 px below the card edge in a full slot (UX-170) and 16.1 px below it in a half slot, so the
  name's capitals start about 19 px below the edge in both, close to the 18 px to their left.
- **The name MUST stay on one line.** A name too long for its column shrinks its font until it fits,
  down to 14 px, then ends in "...". Terry: "It'll incentivize me to use shortened names for localswim."
  Full slots set names at 24 px, half slots at 20 px. In a full slot the 52 px RTR leaves the name about
  174 px, so a 26-character name such as "mobile-onboarding-redesign" reaches the floor and truncates.
- **No separator line between the name and the status.** Considered and declined, 2026-11-13. Size
  (24 px against 14 px), weight (800 against 500) and a 5 px gap already make the two tiers. A rule
  inside a colored card adds one more shape to scan at a glance, and it would compete with the clock
  hand at 12 o'clock on the same card. Hierarchy comes from type, not lines. **The 12 px blurb indent
  (UX-069) is Terry's chosen alternative to that underline:** "It was instead of underline, we liked
  the blurb indent better" (Terry, 2026-11-14). V2 MUST keep the indent and MUST NOT bring the line
  back.
- **The status is indented 12 px under the name instead**, half the name's 24 px em. Terry's idea,
  2026-11-13: "The lighter weight font and a modest indent will be gorgeous to my brain." It separates
  detail from title without adding a shape.
- **Full slots: a two-line detail blurb. Half slots: one line, ending in "...".** Every card on a screen
  has the same height and the same number of detail-blurb lines (Terry: "cards are all one line or all or
  two -- identical card height"). The slot mode is chosen in the same step that draws the cards, before
  the page paints, so it never flickers (section 3.4).
- **More room below the status line, paid from the slot budget.** Terry, 2026-11-13. The health box
  sits 13 px below the top of the screen; the card display area now starts 24 px below it (it was
  15 px, close enough to read as crowded). The 9 px came out of the slots. **Confirmed by Terry**: "now my
  brain feels a clear separation between LIVE and GTK widgets." The two breathing widgets MUST NOT be pulled
  back together. (Card #0049: the health box is now 34 px tall around the same center, so it sits 10 px
  below the top and the card display area starts 20.8 px below it; the card display area itself did not
  move, UX-202.)
- **Inside a full card, 18 px below the last detail-blurb line, and the title line's box 15.4 px from the top
  edge** at its content minimum, 101.7 px with two blurb lines (UX-170). A half card's minimum is 83.5 px with
  one blurb line, and there the two are about 21.8 px and 16.1 px. A shorter screen scrolls rather than
  cutting into it.
  **Correction:** this request was first misread as "more room below the detail blurb" and built as
  22 px inside every card. It was reverted the same day, and the screen-part names in section 2 were
  agreed so it does not happen again.
- **Design for one to three projects; more is the edge case.** Terry, 2026-11-13: "When I juggle three
  projects at once I basically never leave the PC, too much attention needed. Eight would require VERY
  independent work." Polish SHOULD go to the 1–3 card screens. Compact mode is "a reasonable trade in
  what feels like an unlikely case."
- **OBE: the GO TO KEYBOARD banner growing with every ask.** The old banner listed each red project's
  full ask and could push the cards into compact mode. Overtaken by the slot grid: GO TO KEYBOARD is now
  one slot with one detail line of project names, so it can no longer grow.
- **Decided: the project display's large RTR uses the clock hand too** (Terry, 2026-11-13). Weight 900
  like the cards, the hand in the number's color, and padding that reserves the hand's reach so it
  never touches the project name or the label; the label is centered on the number.

Card states, first match wins:

| Order | State | Rule | The overview shows |
|---|---|---|---|
| 1 | Done (dark slate) | Every ticket is finished: `total > 0` and `finished == total` | No card: one more on the GO CODE REVIEW line |
| 2 | **Red** | The project has a needs-you item: a ticket in Needs Terry, or a `needs_me` text | No card: its name in the GO TO KEYBOARD slot. The ask is only on its own display |
| 3 | Gray | Agent silent over 25 min | Name, "Agent silent for ...", RTR if it has one, no arrow |
| 4 | **Yellow** | The first of these: the call is "Running late"; a small block is over its hours; no ticket moved in over 45 min of work; the call is "Toss-up" | Name, one line saying which, RTR, and the arrow when there is a trend |
| 5 | Gray | Too early to call | Name, "Too early to call", RTR if it has one, no arrow |
| 6 | **Green** | Everything else: the call is "On time", or a small block is within its hours | Name, RTR, arrow, nothing else |

- **The rows were renumbered on 2026-12-17** (localswim #0098). Ledger rows UX-001 to UX-236 cite the old
  numbers: old row 3 (yellow) is row 4, old row 4 (gray) is rows 3 (silent) and 5 (too early), and old row 5
  (green) is row 6. Rows 1 and 2 did not change.
- **`contract/api.md` 6.6 is the exact table,** and the server sends each state's `color` and `reason`.
- **A milestone with 0 active hours has no RTR** (api.md 6.3), so its gray card shows the words alone
  (UX-270, UX-276).
- **A small block, fewer than 3 tickets** (section 8, item 10), shows no RTR and no arrow in any state. Its line
  is "0 of 1 done · 0.75 of 2.0 hrs", green or yellow (UX-131), and "Agent silent for ..." when its agent is
  silent. Running late, stalled, toss-up and too early do not apply to it.

- **Gray means "not enough FRESH data to signal green/yellow."** Terry, 2026-11-14, at the MVP-08 phone
  check: "let's change agent silent to the 'too early to call' gray. We can describe that color as 'not
  enough FRESH data to signal green/yellow'." Until then a silent agent's card was yellow, one of the
  yellow rules. A silent card still outranks every yellow rule (api.md 6.6 row 3), and like a too-early card
  it draws no arrow (UX-276, the Lead's call: an arrow is a signal). The change moved the API date to
  2026-11-14 (api.md, Versioning).

- **Red is reserved for "Terry must act".** Terry: "RFW -> In Progress -> RFR are green/yellow. Needs
  Terry is red."
- **Backlog and Blocked never appear on the dashboard.** Terry, 2026-11-13: "that is not data that can
  be actioned so doesn't belong on dashboard." No "1 blocked" note on cards, and no Backlog or Blocked
  rows on project displays. This supersedes the earlier "Blocked still visible" decision (section 7).

### 3.3 Displays 2 and on: one project each

Top to bottom:

1. "All projects" back link, project name.
2. RTR as a very large number in the state color, trend arrow, trend bin in words, the call in words.
3. Needs-you text and a stale-agent warning, when they apply. (The prototype also showed an agent
   `tldr`; the MVP report carries none, 2026-11-13.)
4. **RTR today:** line chart of RTR from the milestone's first stored sample to its last, over midnight too,
   with a dashed line at 1.00 and the times of those two samples under it (UX-271; api.md 6.9). The
   heading still reads "RTR today", though the line is not cut at midnight. Terry on
   seeing a timeline: "that timeline of RTR feels right, that is better than a snapshot."
5. **Projection:** four tiles: chance on time (with "3 landed in last 60m of work, 3 to go"), lands (how early
   or late), RTR at end of block, RTR trend (signed change). When it is too early, one tile says so and
   states the gates. On a done project one tile says "Done" and "Every ticket in this block is finished."
6. **Work against time:** two bars: tickets done of total, and hours used of allocated. The tickets are all
   five lanes, so while one waits on Terry this bar and RTR can disagree (2026-12-15); the page does not
   explain it.
7. **Swimlanes:** one row per counted lane (name, count, share, and its own bar under the row), then
   the 100% bar below them, split into those lanes. Terry, 2026-11-13. Parked lanes (Backlog, Blocked)
   are not shown, and neither is an empty Needs Terry lane: on a green or yellow display it is always 0,
   so those displays show exactly Ready For Work, In progress and Ready for review. **Done lanes take
   the display's color only on green and yellow displays**, like the Work bar, so a yellow display
   never shows green (color follows message, `docs/brand.md` section 5). On red, gray and done
   displays they use the lightest neutral: the first version also tinted them on red displays, which
   painted finished work "get up" red beside Needs Terry, and it was corrected the same day. **Needs
   Terry is red only when it holds a ticket.** Tile captions use `text-wrap:pretty` so a word such as
   "go" is never stranded alone on a line.
   Completed is never a row either, though its tickets count as finished (UX-168, UX-169).
8. Footer: last ticket move, last report time, reporting agent.

**A small block's display** (fewer than 3 tickets) has no RTR, chart or projection tiles: the words of its
state, such as "Under budget" or "Over budget", take the hero, and the needs-you text, the stale-agent warning,
Work against time, Swimlanes and the footer stay (UX-140, UX-273). On a red one, as on any red display, the hero
shows the call the project would have without the ask, and the ask is only in the needs-you text (api.md 6.6).

### 3.4 Loading: no render flicker

Terry's design intent, 2026-11-13. It is more implementation than design, and it is recorded now so the
build honors it. RFC 2119 keywords; the capitals are load-bearing.

- **The page MUST appear once, finished.** No flash of fallback text, no restyle when the typeface
  arrives, and no layout jump as content fills in.
- **The typeface load MUST block text rendering.** Inter's `@font-face` uses `font-display:block`, so the
  browser never draws text in a fallback font first.
- **The page MUST stay hidden until the DOM is built, the first poll has ended, well or badly, and the font
  file is ready, but never longer than 3 s** (UX-247). A good first poll is drawn before the page shows. The
  page then fades in as a whole, over **0.2 s, `ease-in`**.
- **A stuck font or a silent server MUST NOT leave a blank page.** If the font file is not ready within
  the 3 s, the page reveals anyway in the fallback font (UX-107). If no good poll has come by then, or the
  first one failed, it shows the Status line with the waiting box, no cards and no warning line (UX-247).
- **The fade SHOULD be skipped under `prefers-reduced-motion: reduce`.** The page then simply appears.
- **The fade happens once per page load.** The 5-second polls MUST NOT fade, blank or flash the page;
  they change only the values that changed.

The clickable mock follows the first five points; see `html.loading` and `reveal()` in
`mocks/index.html`. The mock's poll rewrites each display's HTML, which shows no visible flash in testing
but is not the "only what changed" update the real page needs and V1's page makes (UX-110).

## 4. Metrics: exact definitions

All constants below are the Architecture chat's guesses unless marked as Terry's. They were measured on
191 real milestones in release v0.08, and Terry kept every one (section 8 item 2).

**The metrics count active work only** (Terry, 2026-12-15; section 8 items 1 and 16). Three readings hold
everywhere in this section, and `contract/api.md` 6.3 states them exactly. RFC 2119 keywords; the capitals
are load-bearing.

- Tickets in Needs Terry MUST be left out, both of the total and of what is left to do.
- Time MUST be active time: a pause changes no metric. Only "Agent silent" runs on wall-clock time.
- The clock MUST be read against the cap now in force, for every sample, so a raised cap does not turn it
  back.

### 4.1 RTR

- `total` = tickets in the five reported lanes except Needs Terry. (`total` in the API counts all five;
  api.md 6.2.)
- `done` = tickets in Ready for review and Completed.
- `work = done / total`.
- `clock = active_hours / cap_hours`, as the newest report gives them. (The prototype also took a block's start
  and end times; V1's report has none.)
- `RTR = work / clock`, defined only when `total > 0` and `clock > 0`.
- A project is done only when every ticket is finished, Needs Terry included. One whose only unfinished
  tickets wait on Terry stays red, with an RTR over the rest.
- The server stores one sample per report: the time, the active hours, and the tickets finished, in total and
  waiting on Terry. It stores none when there is no RTR, or when the report repeats the newest sample within
  60 s (api.md 4.4). Work and clock are worked out when it is read. Hours that go down start the trend again.

### 4.2 Trend (the arrow)

- Take the newest sample and a comparison sample. Of the samples at least 45 active minutes older than the
  newest (`min_history_minutes`), the comparison sample is the one closest to 60 (`trend_minutes`); on a tie,
  the first received. A sample less than 45 minutes older is never taken, even when it is closer to 60.
- The names in code font here and in 4.6 and 4.7 are constants of the server, sent to the page in `thresholds`
  (api.md 6.8). The prototype read them from environment variables; V1 has no such setting.
- `delta = RTR_now - RTR_then`.
- Terry asked for five bins: sharp up, up, flat, down, sharp down.

| Bin | Rule | Arrow |
|---|---|---|
| Sharp up | delta >= +0.20 | straight up |
| Up | delta >= +0.05 | diagonal up |
| Flat | between | right |
| Down | delta <= -0.05 | diagonal down |
| Sharp down | delta <= -0.20 | straight down |

- Known weakness: a block has five to nine tickets, so one landing moves RTR by more than 0.20. In the
  demo every arrow is a "sharp" one. Terry kept the bins as they are on 2026-12-15 (section 8, item 2).

### 4.3 Projection

At the end of the block `clock = 1`, so RTR then equals the share of tickets done. "Will RTR be at or
above 1.0 at the end" is the same question as "will every ticket be done in time". Terry asked for both
directions: recovering to 1.0, and dropping below it.

- `pace = (work_now - work_then) / (clock_now - clock_then)`, floored at 0. This is the RTR of the
  recent stretch alone.
- Projected RTR at end of block: `proj = work_now + pace * (1 - clock_now)`, only while `clock_now < 1`.
- Landing point as a share of the block: `finish = clock_now + (1 - work_now) / pace` when `pace > 0`;
  `finish = clock_now` if already all done.
- Margin shown to Terry: `(1 - finish) * block length`. Positive is "1h 09m early", negative is
  "40m late". With `pace = 0` and tickets still to go there is no landing point, and the tile says "No progress".
- Note that projecting with the whole-block average pace would just return the current RTR. Using the
  recent window is what makes the projection say something new.

### 4.4 Chance of landing on time (the "confidence")

Terry asked how to get confidence in the slope. Tickets are countable events, so:

- `k` = tickets finished in the look-back span, `span` = clock share of that span, `n` = tickets still
  to go, `left = 1 - clock_now`.
- Model: completions arrive as a Poisson process with unknown rate; Jeffreys prior on the rate. The
  count in the time left is then negative-binomial with `r = k + 0.5` and `p = span / (span + left)`.
- `chance = P(N >= n) = 1 - sum over j from 0 to n-1 of NB(j; r, p)`. `n <= 0` gives 1; no time left
  gives 0.
- Effect: 2 tickets in the last hour gives a much wider spread than 8, and the percentage reflects that.
- It is a rough guide. Real work is burstier, tickets differ in size, and a ticket that is 90% done
  counts as zero.

### 4.5 The call

| Call | Rule |
|---|---|
| On time | chance >= 70% |
| Toss-up | between |
| Running late | chance <= 30% |
| Too early to call | no trend available (below) |

### 4.6 "Too early to call"

Terry's request, in election-night terms: if the trend has too little stable history, hold off. No
trend, projection, chance or call is produced until all of these hold:

- A sample at least 45 active minutes older than the newest exists (`min_history_minutes`).
- At least 4 samples lie from the comparison sample of 4.2 to the newest, both included.
- At least 15% of the block has been used (`min_block_used`).

RTR alone gives no verdict in that period. Demo case: one ticket done 20 minutes into a 4-hour block
shows RTR 1.90, which means nothing.

### 4.7 Other timers

- **Stalled:** no change in any lane count for over 45 active minutes (`stall_minutes`). Yellow. It
  stands still between reports, because only a report says how much active time passed.
- **Agent silent:** a project with no report for over 25 wall-clock minutes (`stale_minutes`). Gray (yellow
  until Terry's 2026-11-14 change; section 3.2), plus a warning on its display. The same 25 minutes drives
  the health box's STALE state.

## 5. How the localswim lanes map in

Lanes on Terry's board, in order: Backlog, Ready For Work, In progress, Blocked, Needs Terry, Ready for
review, Completed. Each has a description on the board; the relevant parts are quoted.

| Lane | Board description (short) | In RTR | Dashboard effect |
|---|---|---|---|
| Backlog | Work held back or not yet scoped | No: never reported | Not shown (2026-11-13) |
| Ready For Work | Scoped, authorized work | Yes, unfinished | |
| In progress | Actively executing | Yes, unfinished | |
| Blocked | "Neither Terry nor Bot can advance until an external condition changes" | No: never reported | Not shown (2026-11-13; was a "1 blocked" note on the card) |
| Needs Terry | "Needs a concrete input/action only Terry can supply" | No, left out since 2026-12-15 | Red card and GO TO KEYBOARD; keeps the project from being done |
| Ready for review | "Only Terry review/approval remains" | Yes, finished | The RFR in RTR |
| Completed | Terry reviewed and accepted | Yes, finished | Counted as finished if the agent reports this block's completed cards; never a row of its own (UX-168) |

- Terry on Blocked: "a non factor as neither Bot nor I can move them but still need to monitor (e.g.
  has the replacement hardware arrived at my front door yet?)". **Superseded 2026-11-13:** Terry
  decided Blocked and Backlog are "not data that can be actioned so doesn't belong on dashboard"; the
  monitoring happens on the localswim board itself.
- **A report carries five counts under fixed keys:** `ready_for_work`, `in_progress`, `needs_terry`,
  `ready_for_review` and `completed`. Any other key is refused, Backlog's and Blocked's included (api.md 4.1).
  The prototype matched lanes by name instead, with overrides in the report.
- **Scope trap:** the board is cumulative. Terry's screenshot showed 35 cards in Ready for review and
  327 in Completed. An agent MUST (RFC 2119) report only the cards that belong to the current time block, as the
  chatops post already does. Whole-board counts would make RTR meaningless.

## 6. Architecture

### 6.1 Components

The MVP's shape, set by Terry on 2026-11-13, and V1's:

```
project agent (Codex or Claude) --> swimcoach CLI --> Worker API (Cloudflare Access) --> Durable Object
                                                                                            |
                                     phone browser <-- GET / and GET /api/2026-12-15/state (every 5 s)
```

- **Project agents push their own status.** The agent working a project runs the swimcoach CLI at
  milestone start, after card moves and as a 10-minute heartbeat, but never more often than once every
  5 minutes per milestone (Terry, 2026-11-14). Each update is a complete picture of its (project,
  milestone). There is no swimcoach agent, no monitoring agent and no relay. Contract:
  `docs/planning/mvp-stories.md` MVP-01 and MVP-06.

The prototype's shape, kept for reference only:

```
localswim (CLI) --> monitoring agent (Codex)      --\
worker chats ----> monitoring agent (Claude Code) ---+--> POST /api/report --> swimcoach server --> SQLite
```

- **Prototype only:** monitoring agents pushed, each adding an HTTP POST per project to its existing
  10-minute task.
- **Server (prototype only):** one Python file, standard library only (`http.server`, `sqlite3`), Python
  3.9+. Listens on 0.0.0.0:8787.
- **Page (prototype only):** one static HTML file with inline CSS and JS, no framework, no build step.

### 6.2 API

**Prototype only.** V1's routes are in `contract/api.md`, sections 3 to 6: `POST /api/2026-12-15/report` takes one
report a request, `POST /api/2026-12-15/stop` ends a milestone, and `GET /api/2026-12-15/state` ignores its query
string, so no day boundary cuts the data.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/report` | One report object, or an array of them |
| GET | `/api/state?since=<epoch seconds>` | Everything the page renders. The page passes local midnight, so only today's projects and samples come back |
| DELETE | `/api/projects/<name>` | Remove a project with its samples and events |
| GET | `/healthz` | Liveness |
| GET | `/` | The page |

### 6.3 Report schema

**Prototype only.** The MVP's report, state and CLI are defined in `contract/` (MVP-01): a complete
update of `agent`, `project`, `milestone`, `active_hours`, `cap_hours`, five lane counts and an
optional `needs_me`, with no `status`, `cards` or `tldr`. The prototype's schema below is kept for
reference.

Minimal report, which is all an agent needed to send to the prototype:

```json
{
  "source": "codex",
  "project": "FGA T04",
  "hours": { "used": 1.85, "allocated": 4.0 },
  "lanes": { "Backlog": 0, "Ready For Work": 2, "In progress": 1, "Blocked": 0, "Needs Terry": 0, "Ready for review": 4 }
}
```

| Field | Required | Meaning |
|---|---|---|
| `project` | Yes | Display name and, lowercased, the key. A changed name is a new project |
| `source` | No | Which agent system; shown in the footer |
| `hours.used`, `hours.allocated` | One of hours or block | Wall-clock hours spent and allocated |
| `block.start`, `block.end` | | ISO 8601 with offset; alternative to `hours` |
| `lanes` | One of lanes or cards | Object of lane name to count, in board order (or a list of `{name, count}`) |
| `cards` | | List of `{id, title, lane, blocked, needs_me, note}`; lane counts are derived if `lanes` is absent |
| `needs_me` | No | `true` or one sentence. Raises red by itself. If absent and an attention lane has tickets, the server fills in "1 ticket in Needs Terry" |
| `status` | No | `on_track`, `at_risk`, `behind`, `blocked`, `done`. If absent the server derives it from RTR (>= 1 on track, >= 0.8 at risk, else behind; all done is `done`) |
| `tldr` | No | Summary line for the project display |
| `done_lanes`, `attention_lanes`, `parked_lanes` | No | Override the name matching |
| `events` | No | Extra log lines `{text, kind, ts}` |
| `at` | No | Timestamp of the snapshot if not now. Exists so `demo.py` can backdate history |

Per project, `/api/state` returns the stored snapshot plus `updated_at`, `stale`, `last_move_at`,
`trend` (`delta`, `minutes`, `pace`, `proj`, `finish`, `recent_done`, `to_go`, `chance`, or null when too
early) and `spark` (list of `[time, RTR]`, at most about 80 points). Top level: `now`, `last_report_at`,
the threshold settings, and `events`.

### 6.4 Storage

**Prototype only.** V1 keeps milestones and their samples in one Cloudflare Durable Object, with no events. `stop`
deletes a milestone and its samples, and samples older than 14 days are deleted once a day (`contract/api.md`
sections 5 and 10). V2 MAY choose its own storage (RFC 2119).

SQLite file, WAL mode, default `data/swimcoach.db`.

- `projects(key, snapshot JSON, updated_at)`: latest snapshot per project.
- `samples(key, ts, work, clock, done, total)`: one row per report; feeds trend, projection and the
  timeline.
- `events(id, ts, project, source, kind, text)`: activity log derived by diffing consecutive snapshots.
- Samples and events older than 14 days are deleted (`SWIMCOACH_KEEP_DAYS`).

### 6.5 Hosting

**Prototype only.** V1 runs on Cloudflare (section 14), at the address in `contract/api.md` section 1. V2 MAY
choose its own host (RFC 2119).

- Terry's choice: self-hosted on the LAN, on the dev box or the QNAP NAS (which has VM and container
  hosting).
- Dev box: `python server.py`. Terry's machines are Windows and he prefers cmd over PowerShell.
  Settings are environment variables (`set SWIMCOACH_PORT=8787`).
- QNAP: `docker compose up -d --build` with the Dockerfile and compose file in the reference folder.
  Never built.
- Phone: open `http://<host>:8787`; "Add to Home Screen" gives a full-screen view.

### 6.6 Auth

**Prototype only.** In V1 every request, read or write, passes Cloudflare Access over HTTPS, and the Worker checks
Access's token again (`contract/api.md` section 2).

- Reads are open to anyone on the LAN.
- Writes are open unless `SWIMCOACH_TOKEN` is set, then `Authorization: Bearer <token>` is required on
  POST and DELETE.
- Plain HTTP. Not meant for the internet without a VPN or reverse proxy.

## 7. Decisions and why

| Decision | Why | Rejected alternative |
|---|---|---|
| Self-hosted web page | Terry: not tied to "any single agent framework like Claude or Codex" | A hosted Claude artifact page |
| Project agents push complete updates through the swimcoach CLI (2026-11-13) | The agent moving the cards knows its milestone's cards and time, which no board can supply because cards are not tied to milestones; one hop, no relay | A swimcoach or monitoring agent relaying (the prototype's shape); server reading localswim directly; parsing the chatops text (fragile) |
| Agents send raw counts and hours; server computes RTR | One definition in one place; the agent's 1.23 and the server's 1.24 differ only by rounding | Trusting each agent's own ratio |
| Standard library Python, one HTML file (the prototype only; V1's stack is in section 14) | Runs on a dev box or NAS with nothing to install or build | A framework stack |
| Page polls every 5 s (10 s until 2026-11-14, 30 s until 2026-11-15, 20 s until 2026-12-16) | Phones suspend tabs; polling recovers on its own; agents report at most every 5 minutes | Server push (SSE, WebSocket) |
| Health shown as LIVE/STALE/OFFLINE, displays grayed when not live | Terry's stated worst case is a stale dashboard reading as all good | A "last updated" timestamp alone |
| RTR plus trend plus a call | Terry: RTR "feels necessary but not sufficient"; 0.80 trending up worries him less | RTR thresholds alone (the first version used < 0.8 = behind) |
| Projection framed as "does every ticket land in the block" | Mathematically the same as projecting RTR to 1.0, and readable as "20m early" | Fitting a line to the RTR series |
| Chance from a counting model | Honest about how little a few tickets say | A regression confidence interval on five to nine step changes |
| "Too early to call" gates | Terry asked to "conservatively hold off"; early RTR swings wildly | Showing a verdict from the first report |
| Swipeable displays, minimal overview, one detail display per project | Terry's own mental model, 06:23 message | One scrolling page with tap-to-expand rows (built, then replaced) |
| Fixed alphabetical card order | A card "popping yellow" should happen in a spot he already knows | Worst-first sorting (used in earlier versions) |
| Red only for Needs Terry | Terry's lane colors | Red for running late or a silent agent (built, then changed) |
| Backlog and Blocked out of the math, ~~Blocked still visible~~ and off the dashboard entirely | Terry: Blocked is "a non factor"; **superseded 2026-11-13**: not actionable, so not on the dashboard | Counting Blocked as unfinished work; showing a "1 blocked" note |
| No activity log on the phone | Terry: "that's what I'd go back to PC for" | The timeline that earlier versions showed |
| RTR timeline on the project display | Terry preferred it to a snapshot | A work-versus-time bar as the main graphic |

## 8. Open questions and undecided items

1. **Needs Terry in the denominator: decided 2026-12-15, built in release v0.08 (localswim #0086).** Terry:
   "Leave them out". Tickets in Needs Terry do not count against RTR. He chose it over the architect's
   recommendation to keep counting them, with the measurements in `docs/planning/v0.08-metrics-data.md` in
   front of him. A project whose only unfinished tickets wait on him MUST stay red and MUST NOT show as done
   (RFC 2119 keywords). The project display's Work bar still shows every lane, so it can disagree with RTR
   while a ticket waits.
2. **Thresholds: measured, and kept at today's values (Terry, 2026-12-15).** Release v0.08's replay tool
   suggested looser ones: "Running late" at 10%, and a first call after 15 active minutes, 10% of the cap
   and 2 samples. They showed no gain on releases that ended after 2026-12-04, so the architect
   recommended keeping today's. Terry: "keep thresholds as recommended". The measurements are in
   `docs/planning/v0.08-metrics-data.md`. The values: trend bins (0.05, 0.20), call cutoffs (70%, 30%),
   look-back 60 min, history 45 min, block used 15%, stalled 45 min, all three times in active minutes,
   silent 25 min. All are constants of the server, which works out every call and arrow; the minutes and the
   block used also reach the page in `thresholds` (`contract/api.md` 6.8). Changing one is a contract
   change.
3. **Gray and slate colors: confirmed 2026-12-16 (localswim #0078).** Terry specified only green, yellow
   and red; the Architecture chat added gray (not enough fresh data: too early to call, or a silent agent) and
   dark slate (done). Shown both on today's page at his iPad's size, he took the architect's recommendation to
   keep both unchanged: "whatever you recommend is fine". His words of 2026-11-14 already leaned that way:
   gray in section 3.2, slate in item 15.
4. **Reading localswim directly.** Terry called it "below planning radar" and deferred to Claude. The
   localswim README shows an HTTP API with an OpenAPI spec, `board get --view lanes` and
   `activity list`. Only the README was read, not the spec or code, and no card-count field was
   confirmed. The recommendation given: run the push model for a day or two first; add direct reads if
   agent reports prove flaky. It could not replace the agents, because the time block and the
   worker-chat context are not on the board.
5. **Per-ticket detail.** The prototype's API accepted `cards`. V1's report carries counts only, the API refuses
   the field (`contract/api.md` 4.1), and the page lists no tickets.
6. **Tablet layout.** Decided 2026-12-01 (localswim #0069), and changed 2026-12-13 (#0073): on
   the iPad the page is the phone's design at 1.09 with a 4/9 grid, in portrait; see section 3.2.
   A laptop browser still centers a phone-width column. An earlier two-column layout was dropped.
7. **Screen staying awake: handled in V1** (localswim #0060 and #0069). The page holds a screen wake lock while it
   is in view: on the phone until 30 minutes pass with no touch, to spare its OLED (UX-213), and on the iPad with
   no limit (UX-217).
8. **Stack for the MVP: decided 2026-11-13, see section 14.** On localswim's languages: there are two
   repositories. `TerryOtt/localswim` is localswim's **MVP** (called V1 in its own docs), in Python
   (`src/localswim/api_endpoint.py`), and is what runs today; Terry calls it "a huge win".
   `localswim/localswim` is its "do it right" rebuild (V2 there), in Go with a fresh TypeScript UI: the
   same play swimcoach is now running. An earlier edit of this item wrongly said localswim is only
   Python.
9. **Whether the `at` field should exist in production: decided, it does not.** It let any caller backdate a
   report. V1's report has no time field, and the server's clock stamps it; only a test deployment reads a
   clock from a request header (`contract/api.md` section 9).
10. **What a time block is.** Terry, 2026-11-13: he runs **two four-hour milestones a day**, and four
    hours of work "USUALLY turns into 5-10 stories"; 2-3 stories is possible but "real unusual". So a
    time block is a 4-hour milestone of about 5 to 10 stories, close to this document's original 5 to 9
    assumption. Each block ends in a demo: Terry, "we've had a good day with two demos a day per
    project". A demo waiting on Terry is one of his own gates, so under D3 it is a Needs Terry item.
    **Correction:** an earlier version of this item equated a time block with a localswim
    dependency turn (1 to 11 stories, read from `localswim/localswim` epic #0514's plan). Those turns are
    an epic's planning layers, not Terry's time blocks. A small block still makes RTR nearly binary, so
    **D1 (decided 2026-11-13) stays as the rule for that rare case:** a block with fewer than 3 stories
    shows no RTR or clock hand; its card shows "1 of 2 done" and hours used of allocated, green under
    budget, yellow once over, red only for Needs Terry. A silent agent turns it gray, like any card (UX-151).
11. **Stories carry hour estimates** (1.5 to 2.5 h each in epic #0514's plan), and the old Codex watcher
    already reported each In Progress ticket's wall-clock time against its estimate. D2 (2026-11-13) kept
    RTR counting tickets and wanted an optional per-ticket `estimate_hours` in the report, so weighting
    could be switched on later. **That half is retired, 2026-12-15:** reports carry counts only. Terry
    took the architect's recommendation ("Whatever you recommend is fine") after 277 real estimates,
    used as weights, left RTR's verdict unchanged (`docs/planning/v0.08-metrics-data.md`, finding 4).
    `contract/README.md`, "Open for Terry" item 1, is closed (localswim #0086).
12. **Gates are the Needs-Terry moments.** Turns wait on explicit gates (Architect release, Terry's
    visual confirmation before T3, Terry owns Completed and cutover). **Decided 2026-11-13 (D3):** only
    Terry's own gates are Needs Terry items (red, GO TO KEYBOARD, with the ask); agent-owned gates change
    nothing, and a ticket in Ready for Review is not by itself a request.
13. **Hiding a finished milestone from the phone (deferred, after the MVP).** Terry, 2026-11-13: a
    simple tap on the page MAY later let him dismiss a (project, milestone) he no longer wants to see,
    for example once the next increment has started. For the MVP, entries are removed only by the
    project agent's swimcoach CLI stop command, because that is easier. The MVP's page MUST NOT grow
    this control. V1's has not: a finished milestone leaves the grid for the GO CODE REVIEW line (UX-173), and
    only `stop` removes it.
14. **Push updates to the page (Terry, 2026-11-13).** The page polls `GET /api/2026-12-15/state` every 5 seconds
    (10 until 2026-11-14, 30 until 2026-11-15, 20 until 2026-12-16), and polling is fine for the MVP. Push
    (server-to-page updates, for example SSE from the Board Durable Object) was a goal for V1 and is
    REQUIRED for V2. V2 MUST still handle a phone that slept and lost its connection, by reading the full
    state on wake. Worker-level Access does not support WebSockets,
    so SSE over plain HTTP is the likely route on Cloudflare.
    **Decided 2026-12-16 (localswim #0078): push waits for V2, and V1 polls every 5 seconds instead.** Terry:
    "Push goes V2, let's do 5 second poll in V1" (built in localswim #0087; UX-232). The reasons he was given:
    agents report at most every 5 minutes, so push saves seconds; V2 rebuilds it from nothing; and it
    changes what LIVE and OFFLINE mean. For V2, from Cloudflare's Durable Objects pricing, lifecycle and
    limits pages, read that day: an open response stream keeps an object active and billed, so one object
    streaming all day uses about 332,000 GB-s in a 30-day month, of 400,000 included for the whole account.
    An idle object that can hibernate is not billed for duration, so polling costs almost none. No page read
    says what happens to an open stream when its Access session expires, or when an iPad's home-screen web
    app sleeps and wakes; V2 MUST test both (RFC 2119 keywords). **Decided 2026-12-17 (localswim #0105): push is release 2.1, not 2.0.** Terry:
    "2.1 will be a feature release with HTTPS push rather than poll". So where this item says V2, read 2.1, and 2.0 polls
    every 5 seconds as V1 does (`vision-2.0.md` section 8).
15. **Is a done milestone a GO TO KEYBOARD call? No (Terry, 2026-12-17, localswim #0107: "Keep it quiet").** What follows is how it
    stood from 2026-11-14. A done milestone MAY
    become a Needs Terry call, because reviewing a four-hour block's code is keyboard work: "I _do_ need
    to code review a four hour chunk of work which is definitely not something I do on my phone." That
    would revise D3 ("Ready For Review alone is not a request"), under which a done milestone stays quiet
    slate. Not decided. Card #0034 on the `swimcoach` localswim board built the quiet version, which is V1's: done
    milestones leave the grid for a slate "GO CODE REVIEW · N" line above the page dots (UX-175), a nudge to
    review and then have the agent send `stop`. Two constraints, Terry, 2026-11-14: "slate feels right.
    Red means 'blocked' so we need another action color", so if done becomes a call it MUST get an
    action color of its own, never red; and a GO CODE REVIEW slot at the top, like GO TO KEYBOARD, MAY
    come "in the future not now".
16. **Only active time counts toward trend: decided 2026-12-15, built in release v0.08 (localswim #0086).**
    Terry: "I only want to see what active progress is trending; agent work shouldn't get punished because I
    took a nap". The trend, the pace behind the call, and the stall timer MUST be measured in active hours, so
    a pause changes none of them (RFC 2119 keywords). Before, they used wall-clock time, and a paused project
    read "Running late" (`docs/planning/v0.08-metrics-data.md`, finding 1). The pace looks back 60 active
    minutes; every threshold kept its value (item 2).
17. **Two agents reporting one milestone with slightly different hours: closed 2026-12-17, no change (localswim #0107).**
    Terry: "I will only ever work one agent per project at any time", and "I may switch agent, but agents have a mutex on a
    project". So two agents never report in turn, and neither 2.0 nor 2.1 plans a fix. What happens on 1.0, replayed that
    day: a report whose `active_hours` is lower than the one before it restarts the milestone's trend (`contract/api.md`
    4.4 step 4). One switch of agent that lowers the hours by 6 minutes shows Too early to call for 45 minutes of work,
    and then the trend is back. Two agents in turn, 6 minutes apart, would have kept it there for good.

## 9. Design history (superseded; source not kept)

In order, each replaced by the next:

1. **Classic dashboard.** Four tiles (Active, Need you, Off pace, Done), a needs-you banner, project
   cards with Work and Clock bars and a ticket list, an activity timeline, two columns on tablets. Used
   agent-supplied status and wall-clock start/end times.
2. **Chatops mirror.** After Terry pasted the real post: "Needed at keyboard: YES/NO" line, RFR / Time as
   the headline number, lanes with percentages, hours used of allocated.
3. **Glance rows.** After "I need to control my urges and keep it simple": one row per project sorted
   worst first, a "Strugglebus: names" verdict line, tap to expand.
4. **Health, trend, projection, chance, too early to call** added to those rows, with a percent "on
   time" on each row.
5. **Three things per row** (Terry's list): RTR, five-bin arrow, the call; then the RTR sparkline moved
   into the row.
6. **Swipeable displays** with red for late or silent projects and a pink GO TO KEYBOARD banner.
7. **Current:** red reserved for Needs Terry, parked lanes, red banner.

## 10. Out of scope for v1

- Any activity log or per-ticket list on the phone.
- Push notifications to the phone. The chime needs the page open.
- Reading localswim directly.
- Reporting, analytics, and the history of stopped milestones. The page shows every milestone still tracked,
  whatever day it started, and nothing after its `stop`.
- Cost or token tracking (offered at the start; Terry did not pick it).
- Controlling agents or the board from the dashboard. It is read-only.
- Multiple users and accounts of swimcoach's own. (Internet exposure and HTTPS were on this list for the
  prototype. V1 is on the internet, over HTTPS, behind Cloudflare Access.)

## 11. Known gaps and defects in the prototype

- **`AGENT_PROMPT.md` uses a bash heredoc with curl.** On Windows cmd the agent would write the JSON to
  a file and run `curl -sS -X POST %SWIMCOACH_URL%/api/report -H "Content-Type: application/json" -d @report.json`.
  Its last two bullets (token, POST failure) sit under "Optional" by mistake and one repeats an earlier
  rule.
- **Day rollover.** The page asks for data since local midnight. A block that spans midnight loses its
  earlier samples, so it drops back to "too early to call".
- **Hours-based clock only moves when a report arrives.** Between reports RTR is frozen. Start/end
  blocks move continuously.
- **Derived `status` uses the server's current time, not `at`.** Only affects backdated reports with
  start/end blocks.
- **"Stalled" resets on any lane count change,** including Backlog and Blocked.
- **Events are still recorded and returned,** though nothing displays them.
- **`status: done` is the only way a card leaves the active set early;** otherwise it stays until
  midnight.
- **Header wraps in the OFFLINE state at iPhone width.** The longer "OFFLINE 4m" box pushes the clock
  and the Alerts button onto two lines (see `img/state-offline.png`). Found when rendering these
  screenshots.
- **"‹ All projects" does nothing.** The overview's page key is `'\u0000all'`; HTML parsing turns the
  NUL in the link's `data-go` attribute into U+FFFD, so the key never matches. Swiping back works.
  Found while click-testing the mock, which uses `'*all*'` instead.
- **Long project names truncate on the overview cards** ("demo: mobile-o..."). Fine for short real names,
  but worth deciding on.
- **No tests.** Checks were manual: curl, JSON inspection and screenshots.
- **Not verified:** real swipe behavior and scroll-snap on iOS Safari, the chime on iOS, safe-area
  insets on a real device, Docker build, Windows paths.

## 12. The prototype README

- [`reference/prototype/README.md`](../reference/prototype/README.md) was last rewritten at the final
  design step and **matches the prototype source.** Nothing in it is outdated relative to that code.
- **It describes the prototype, not the product.**
- "Run it" says `python3 server.py`; on Terry's Windows machines that is `python server.py` or
  `py server.py`.
- It does not mention the `at` field, the `events` field, or the gaps in section 11.

## 13. Changes made in the v1 mocks

**This section is history, from 2026-11-13.** Later decisions changed some rows (the good-news green, how names are cut,
the age in the LIVE box). Where it differs from the UX ledger or `brand.md`, they win (RFC 2119: V2 MUST follow them).

Design changes in [`mocks/index.html`](../mocks/index.html) relative to the prototype, as the mock phase ended.

| Change | Why |
|---|---|
| "Alerts off/on" text button replaced by a bell icon (slashed when off) | The text button made the header wrap to two lines in the OFFLINE state at iPhone width |
| Project names on overview cards wrap to two lines, then truncate | Names like "mobile-onboarding" were cut to "mobile-o..." |
| Page dots are tappable | A second way to move between displays besides swiping |
| Overview key changed from `'\u0000all'` to `'*all*'` | Fixes the broken "‹ All projects" link (section 11) |
| LIVE box drops "now"; it shows an age only from 1 min ("7m") | Terry, 2026-11-13: "now" was noise next to LIVE. **Confirmed by Terry** |
| Overview trend arrows sit on a clock around the RTR's final digit (12 strong up, 1:30 up, 3 flat, 4:30 down, 6 hard down) instead of beside the number | Terry's idea, 2026-11-13, tried in the mock because "changes are cheap". Section 3.2 has the details. **Confirmed by Terry** |
| The mock's 45 one-off colors folded into a token palette: four brand colors from the mark, a slate ramp that includes the mark's grays, and status colors. Good news becomes lane green (`--ok` `#4BCE97`, fill `#1B6445`, white 7.11:1 AAA); done becomes quiet slate; the teal accent becomes lane blue | Terry, 2026-11-13: "now that we're building a brand palette, let's use it." See `docs/brand.md` section 5. **Confirmed by Terry** |
| Wordmark recolored: "swim" in lane blue `#85B8FF`, "coach" in lane amber `#E2A100`, replacing white plus teal `#5eead4` | Terry, 2026-11-13, chose W2 of four measured pairs. Both colors come from the mark; see `docs/brand.md` section 3. **Confirmed by Terry** |
| A swimcoach mark replaces the wave favicon: the localswim mark, unchanged, on a stack of two gray boards stepping up and right. It is the favicon, the iPhone home-screen icon, and a 26 px mark beside the wordmark (34 px since #0048) | Terry, 2026-11-13: swimcoach watches many localswim boards, and its logo should come from the same family. Chosen from four design rounds; see `design/logo/README.md`. **Confirmed by Terry** |
| Text set in the Inter typeface (v4.1, Latin subset, embedded in the mock) instead of the system font | Terry's choice, 2026-11-13. Embedded as a data URI so the mock stays one file with no network. OFL 1.1 credit in `THIRD-PARTY-NOTICES.md` and `third_party/inter/`. **Confirmed by Terry** |
| One good-news fill: the LIVE box and green cards both use `--ok-fill` `#166534` with pure white text; green-card subtitles lose their 85% opacity | Terry, 2026-11-13: the LIVE box (`#166534`) and the cards (`#15803d`) were two near-identical greens. He asked for one green, kept white on green, and set WCAG AAA for that pairing. White on `#15803d` measured 5.02:1, and the 85% white subtitles 4.09:1, which fails even AA. White on `#166534` measures 7.13:1. **Confirmed by Terry** |

## 14. Build plan: MVP, then a greenfield V2

**V2's brief is [`vision-2.0.md`](vision-2.0.md)** (localswim #0105, 2026-12-17). This section keeps the decisions it rests on.

Terry's plan, 2026-11-13. RFC 2119 keywords; the capitals are load-bearing.

**The sequence is MVP, then V1, then V2** (Terry, 2026-11-14: "gonna go MVP then V1"; "V1 is
semi-stable and V2 will be rewrite"). V1 is the semi-stable version that follows the MVP; its
requirements are the UX ledger rows marked `Yes` at MVP acceptance. V2 is the greenfield rewrite this
section describes. **V1 extends the MVP's code** (Terry, 2026-11-14: "V1 will extend MVP code"), so
the zero-reuse rule below binds V2, not V1.

- **The MVP exists to find out what Terry wants: it is requirements discovery.** It gets the UX right on
  the real phone, with real agents, shipping fast and changing until it "feels right". Vendor and
  language lock-in do not matter for it. The precedent, in Terry's words: `TerryOtt/localswim` "was
  finding out what I wanted/requirements", and `localswim/localswim` "is the 0% reuse rewrite".
- **V2 rebuilds everything V1 does, as a cleanroom build, with no code inherited** (Terry, 2026-12-16,
  localswim #0080). Asked whether V2 rebuilds the MVP's behavior or V1's: "V1's", then "Yeah do a cleanroom
  greenfield build of everything V1 did. We get a chance to reduce tech debt because the V1 deployment is our
  requirements", and "We were run and gun for V1 as we should be, but now that I know I love it, let's 'build
  it right'". This replaces "the MVP" with "V1" in the next bullet and wherever this section says what V2
  rebuilds. Push updates come after it, in release 2.1 (section 8, item 14;
  Terry, 2026-12-17). Terry the same day: "explicit plan to look at 1.0 code and 2.0 code and confirm tech debt came down
  sharply" (`vision-2.0.md` section 4). RFC 2119 keywords:
  - The sessions that build V2 MUST work from the contract, the UX ledger, the acceptance suites, this document,
    the brand guide and the running V1. They MUST NOT read V1's source (`src/`, `public/`, `cli/`, `test/`).
    The architect's reading of "cleanroom".
  - So anything V1 does that is written down nowhere but in its code would be lost. Each such behavior MUST be
    written down, with a check, before V2 is built (release v0.10).
- **As first decided, for the MVP: V2 rebuilds exactly what the MVP does, from greenfield, with no code
  inherited.** Terry: "build
  _exactly what the MVP does right now_ from greenfield ... burn the tech debt to the ground", with
  "the _rare perfect requirements_: 'I want EXACTLY THE MVP FUNCTIONALITY no more no less.'" V2 MAY
  choose a different language, host and design.
- **Consequence for the MVP: its behavior is the deliverable, so it MUST be pinned down outside its
  code.** The things that cross to V2 are the HTTP API contract, the report and state schemas, the
  metric definitions (section 4), the display rules (sections 3 and 13, `docs/brand.md`), and a
  black-box acceptance suite that drives the running MVP through its API and pages. The suite SHOULD
  NOT import MVP code, so V2 can run the same suite unchanged and pass it. Code, tests of internals
  and build tooling are throwaway.
- **MVP stack, decided 2026-11-13.** Terry delegated the call after making his case (below); lock-in
  does not matter for the MVP:
  - One Cloudflare Worker (Terry already has Workers Paid) serving the page as static assets plus
    `/api/state` and `/api/report`.
  - One SQLite-backed Durable Object holding the board: the prototype's `projects`, `samples` and
    `events` tables (as built, V1 stores no events), and the metric math ported to one TypeScript module.
  - Cloudflare Access in front of the whole host: one login per long session on the phone, and an
    Access service token the swimcoach CLI uses on behalf of the project agents.
  - Why not a home server: the laptop that runs the agents travels, so the server has to be reachable
    from anywhere anyway, and a home box going down would show OFFLINE for a hardware reason, the
    exact false alarm the health box exists to avoid.
  - **Why it beat Terry's counter for the MVP.** His counter: a CGO-disabled, statically linked Go
    server in a `scratch` container, with SQLite (in the container or its own), on QNAP Container
    Station or AWS ECS/Fargate. The deciding point: to reach a home box from cellular and from the
    traveling laptop, the QNAP route still needs a Cloudflare Tunnel and Cloudflare Access, so it is
    Cloudflare plus two home containers rather than Cloudflare alone, and a NAS outage shows OFFLINE
    for a hardware reason. A purely in-memory variant was set aside separately: agents push only the
    present, so a restart loses the history that trend, projection, chance, the "too early to call"
    gate and the RTR timeline need (at least 45 minutes of samples).
- **Lesson from localswim, which runs the same play.** localswim's Python MVP worked; its rebuild
  (Terry: "a UI/UX I adore but Do It Right") reproduces that MVP's UI from observation with no code
  reuse (`localswim/localswim` `docs/planning/0514-v1-drop-in-remit.md`). Its first
  candidate "passed technical and functional checks but failed Terry's UI/UX review", and the team
  then had to reconstruct an observed contract from the running V1 (`0582-observed-contract.md`),
  whose own review found that screenshots without a recorded CSS viewport, scale and zoom, and stills
  without recorded interactions, could not prove equivalence. **So the swimcoach MVP MUST keep its UX
  contract as it goes, not reconstruct it later:** the rules and measurements in this document, renders
  at a recorded viewport (402 × 874 CSS px at 3×, already true of `design/ui-mock/`), a written ledger
  of states and transitions, and Terry's visual acceptance as an explicit gate alongside the black-box
  suite.
- **V2 runs on Cloudflare Workers** (Terry, 2026-12-17, localswim #0105: "CF workers is preferable"). The next bullet is what
  was considered before.
- **Leading V2 candidate until then: Terry's design.** A statically linked Go binary in `scratch` with SQLite,
  hosted anywhere (QNAP, Fargate). Open requirement if it ever drops persistence: agents backfill
  today's samples from localswim's persisted lane history after a server restart.
