// The live cases: one milestone's life, in order, each step sent by the real command and then read off
// the real page. Each report is complete (cli.md section 2), so a case does not need the one before it.
import assert from "node:assert/strict";
import { STATE_PATH } from "../api/transport.ts";
import { COLOR } from "../ui/cases/overview-kit.ts";
import type { Live, Shown } from "./live.ts";

interface LiveCase {
  /** The contract sections the case holds the service and the page to. */
  readonly cites: string;
  /** The UX ledger rows it reads off the page. Every one MUST be live (ledger.ts). */
  readonly ids: readonly string[];
  readonly title: string;
  run: (live: Live) => Promise<void>;
}

/** Ready For Work, In progress, Needs Terry, Ready for review, Completed. */
type Lanes = readonly [number, number, number, number, number];

const LANE_FLAGS = [
  "--ready-for-work",
  "--in-progress",
  "--needs-terry",
  "--ready-for-review",
  "--completed",
] as const;
const CAP_HOURS = 4;
const ASK = "Confirm the demo build on your phone.";
const SERVER_ASK = "2 tickets in Needs Terry";

/** Sends one complete report. The cases give lanes different counts, so a swapped pair shows. */
function report(live: Live, hours: number, lanes: Lanes, needsMe?: string): Promise<void> {
  const flags = ["--agent", "claude", "--active-hours", `${hours}`, "--cap-hours", `${CAP_HOURS}`];
  flags.push(...LANE_FLAGS.flatMap((flag, index) => [flag, `${lanes[index]}`]));
  if (needsMe !== undefined) {
    flags.push("--needs-me", needsMe);
  }
  return live.run("report", flags);
}

/** Asserts the milestone has a Card of its own, with this RTR. */
function hasCard(shown: Shown, rtr: string): void {
  assert.ok(shown.card, "The milestone has no Card.");
  assert.equal(shown.card.rtr, rtr, `The Card's RTR is ${shown.card.rtr}, not ${rtr}.`);
}

/** Asserts the milestone's project display holds every one of these. */
function displays(shown: Shown, ...wanted: readonly RegExp[]): void {
  assert.ok(shown.display !== undefined, "The milestone has no project display.");
  for (const text of wanted) {
    assert.match(shown.display, text);
  }
}

/**
 * Asserts the milestone is in GO TO KEYBOARD on its red (docs/brand.md section 5, --bad-fill), has no Card of
 * its own, and shows its ask. UX-047 also asks for a breath, which is the browser suite's to prove.
 */
function asks(shown: Shown, ask: string): void {
  assert.ok(shown.keyboard, "GO TO KEYBOARD does not name the milestone.");
  assert.equal(
    shown.keyboard.bg,
    COLOR.badFill,
    `GO TO KEYBOARD is ${shown.keyboard.bg}, not red.`,
  );
  assert.equal(shown.card, undefined, "A red project has no Card of its own.");
  displays(shown, /go to keyboard:/iu);
  assert.ok(shown.display?.includes(ask), `The display does not show "${ask}": ${shown.display}`);
}

const cases: readonly LiveCase[] = [
  {
    cites: "api.md 4.4, 6.2, 6.3",
    ids: ["UX-031", "UX-091", "UX-168", "UX-229"],
    title:
      "A new milestone's card arrives on a page that is already open, with the numbers reported",
    async run(live) {
      await live.see((shown) => assert.equal(shown.card, undefined));
      await report(live, 1.2, [5, 2, 0, 1, 2]);
      await live.see((shown) => {
        // 3 of 10 tickets in 1.2 of 4 hours: work 0.30 over clock 0.30.
        hasCard(shown, "1.00");
        displays(
          shown,
          /\b3 of 10 tickets/iu,
          /\b1\.2 of 4\.0 hrs/iu,
          /ready for work\s*5\s*50%/iu,
          /in progress\s*2\s*20%/iu,
          /ready for review\s*1\s*10%/iu,
          /by claude\b/iu,
        );
      });
      const service = new URL(live.page.url()).origin;
      assert.deepEqual([...live.origins], [service], "The page asks its own service only.");
      assert.equal(live.pollStatuses.at(-1), 200, `The page got its state from ${STATE_PATH}.`);
    },
  },
  {
    cites: "api.md 4.4",
    ids: ["UX-031", "UX-168", "UX-229"],
    title: "A changed milestone's card and display show the new numbers",
    async run(live) {
      await report(live, 1.5, [3, 1, 0, 4, 2]);
      await live.see((shown) => {
        // 6 of 10 tickets in 1.5 of 4 hours: work 0.60 over clock 0.375.
        hasCard(shown, "1.60");
        displays(
          shown,
          /\b6 of 10 tickets/iu,
          /\b1\.5 of 4\.0 hrs/iu,
          /ready for work\s*3\s*30%/iu,
          /in progress\s*1\s*10%/iu,
          /ready for review\s*4\s*40%/iu,
        );
      });
    },
  },
  {
    cites: "api.md 6.4, 6.6",
    ids: ["UX-035", "UX-051", "UX-055"],
    title:
      "A milestone that asks for Terry goes to GO TO KEYBOARD, and its display shows its sentence",
    async run(live) {
      await report(live, 1.5, [3, 1, 0, 4, 2], ASK);
      await live.see((shown) => asks(shown, ASK));
    },
  },
  {
    cites: "api.md 6.4, 6.6",
    ids: ["UX-035", "UX-051", "UX-055"],
    title: "Cards in Needs Terry with no sentence ask in the server's own words",
    async run(live) {
      await report(live, 1.5, [2, 0, 2, 4, 2]);
      await live.see((shown) => {
        asks(shown, SERVER_ASK);
        displays(shown, /needs terry\s*2\s*20%/iu);
      });
    },
  },
  {
    cites: "api.md 6.2, 6.6",
    ids: ["UX-092", "UX-173", "UX-175"],
    title:
      "A done milestone leaves the cards for the GO CODE REVIEW line, and its display says Done",
    async run(live) {
      await report(live, 2, [0, 0, 0, 7, 3]);
      await live.see((shown) => {
        displays(shown, /\b10 of 10 tickets/iu, /every ticket in this block is finished/iu);
        assert.equal(shown.card, undefined, "A done milestone has no Card.");
        assert.equal(shown.keyboard, undefined, "A done milestone asks for nothing.");
      });
      await live.page.getByText(/GO CODE REVIEW/u).waitFor();
    },
  },
  {
    cites: "api.md 5; cli.md 3",
    ids: ["UX-250"],
    title: "A stopped milestone leaves the page",
    async run(live) {
      // Back among the cards first, so that a card leaves and a page that never had it fails here:
      // 9 of 10 tickets in 2 of 4 hours.
      await report(live, 2, [1, 0, 0, 7, 2]);
      await live.see((shown) => hasCard(shown, "1.80"));
      await live.run("stop");
      await live.see((shown) => {
        assert.deepEqual(shown, { card: undefined, keyboard: undefined, display: undefined });
      });
    },
  },
];

export type { LiveCase };
export { cases };
