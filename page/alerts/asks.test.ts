// What a new ask is (UX-237, UX-238, UX-239, UX-280) and the tab's title (UX-245).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import { asksOf, hasNewAsk, TITLE, titleFor } from "./asks.ts";

const EXAMPLES = new URL("../../contract/schemas/examples/", import.meta.url);
const AFTERNOON = JSON.parse(readFileSync(new URL("state.afternoon.json", EXAMPLES), "utf8")) as StateBody;
const RED = AFTERNOON.milestones.find((m) => m.color === "red") as Milestone;
const GREEN = AFTERNOON.milestones.find((m) => m.color === "green") as Milestone;

/** A red milestone of `project` and `milestone` asking in `words`, or a done one when `done` is true. */
function ask(project: string, milestone: string, words: string, done = false): Milestone {
  return { ...RED, project, milestone, needs_me: words, ...(done ? { color: "done", reason: "done" } : {}) };
}

function bodyOf(...milestones: Milestone[]): StateBody {
  return { ...AFTERNOON, milestones };
}

/** Whether going from `last` to `next` alerts. */
function alerts(last: StateBody, next: StateBody): boolean {
  return hasNewAsk(asksOf(last), asksOf(next));
}

describe("asksOf and hasNewAsk", () => {
  it("finds the one ask of the afternoon example", () => {
    assert.equal(asksOf(AFTERNOON).size, 1);
  });

  it("is silent for the same ask in the next poll (UX-237)", () => {
    const one = bodyOf(GREEN, ask("delta", "T02", "Choose a database"));
    assert.equal(alerts(one, one), false);
  });

  it("alerts for new words on a card that already asks, and for one that comes back (UX-237)", () => {
    const first = bodyOf(ask("delta", "T02", "1 ticket in Needs Terry"));
    const second = bodyOf(ask("delta", "T02", "2 tickets in Needs Terry"));
    const none = bodyOf(GREEN);
    assert.equal(alerts(first, second), true);
    assert.equal(alerts(second, none), false, "An ask that goes is silent.");
    assert.equal(alerts(none, second), true, "One that comes back alerts again.");
  });

  it("alerts for the same words from another project or the project's next milestone (UX-237)", () => {
    const words = "1 ticket in Needs Terry";
    const delta = bodyOf(ask("delta", "T03", words));
    assert.equal(alerts(delta, bodyOf(ask("delta", "T03", words), ask("echo", "T03", words))), true);
    assert.equal(alerts(delta, bodyOf(ask("delta", "T04", words))), true);
  });

  it("takes a milestone by its key, so a change of ASCII case is the same ask", () => {
    assert.equal(alerts(bodyOf(ask("Delta", "T02", "Go")), bodyOf(ask("delta", "t02", "Go"))), false);
  });

  it("takes many new asks in one poll as one alert (UX-239)", () => {
    const three = bodyOf(ask("delta", "T02", "A"), ask("echo", "T02", "B"), ask("foxtrot", "T02", "C"));
    assert.equal(alerts(bodyOf(GREEN), three), true);
    assert.equal(alerts(three, three), false);
  });

  it("never counts a done milestone's ask, and counts it again once it is taken up (UX-280)", () => {
    const done = bodyOf(ask("delta", "T02", "Choose a database", true));
    const open = bodyOf(ask("delta", "T02", "Choose a database"));
    assert.equal(asksOf(done).size, 0);
    assert.equal(alerts(bodyOf(GREEN), done), false);
    assert.equal(alerts(done, open), true);
    assert.equal(alerts(open, done), false);
  });
});

describe("titleFor", () => {
  it("is swimcoach with no board and with no asks (UX-245)", () => {
    assert.equal(titleFor(null), TITLE);
    assert.equal(titleFor(bodyOf(GREEN)), "swimcoach");
  });

  it("counts the milestones that ask now, and no done one (UX-245, UX-280)", () => {
    assert.equal(titleFor(bodyOf(GREEN, ask("delta", "T02", "A"), ask("echo", "T02", "B"))), "(2) swimcoach");
    assert.equal(titleFor(bodyOf(ask("delta", "T02", "A"), ask("echo", "T02", "B", true))), "(1) swimcoach");
  });
});
