// shared/lanes.ts's own tests: lanesFrom keeps LANE_KEYS's order, and finishedOf and totalOf give what each of the four
// sums they replaced gave (localswim #0145).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { LANE_KEYS, type Lanes } from "./contract.ts";
import { FINISHED_LANES, finishedOf, lanesFrom, totalOf } from "./lanes.ts";

/** The four sums as each place wrote them before, letter for letter. */
const BEFORE = {
  store(lanes: Lanes): readonly [number, number] {
    const finished = lanes.ready_for_review + lanes.completed;
    const total = lanes.ready_for_work + lanes.in_progress + lanes.needs_terry + finished;
    return [finished, total];
  },
  state(lanes: Lanes): readonly [number, number] {
    const finished = lanes.ready_for_review + lanes.completed;
    const total = LANE_KEYS.reduce((sum, key) => sum + lanes[key], 0);
    return [finished, total];
  },
  math(lanes: Lanes): readonly [number, number] {
    const finished = lanes.ready_for_review + lanes.completed;
    const total = lanes.ready_for_work + lanes.in_progress + lanes.needs_terry + lanes.ready_for_review + lanes.completed;
    return [finished, total];
  },
  command(lanes: Lanes): readonly [number, number] {
    const finished = lanes.ready_for_review + lanes.completed;
    const total = lanes.ready_for_work + lanes.in_progress + lanes.needs_terry + finished;
    return [finished, total];
  },
};

/** Every lane at 0, 1, 2 and 999 in turn, and a spread of mixed counts. */
function samples(): Lanes[] {
  const counts = [0, 1, 2, 999];
  const found: Lanes[] = [];
  for (const a of counts) {
    for (const b of counts) {
      for (const c of counts) {
        for (const d of counts) {
          for (const e of counts) {
            found.push({ ready_for_work: a, in_progress: b, needs_terry: c, ready_for_review: d, completed: e });
          }
        }
      }
    }
  }
  let seed = 145;
  for (let index = 0; index < 500; index += 1) {
    found.push(
      lanesFrom(() => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return seed % 1000;
      }),
    );
  }
  return found;
}

describe("The lanes, named once", () => {
  test("lanesFrom gives every lane of LANE_KEYS, in that order, and no other", () => {
    const lanes = lanesFrom((key) => LANE_KEYS.indexOf(key) * 10);
    assert.deepEqual(Object.keys(lanes), [...LANE_KEYS]);
    assert.deepEqual(Object.values(lanes), [0, 10, 20, 30, 40]);
  });

  test("lanesFrom puts the keys in LANE_KEYS's order whatever order the source holds them in", () => {
    const shuffled: Lanes = { completed: 5, ready_for_review: 4, needs_terry: 3, in_progress: 2, ready_for_work: 1 };
    assert.deepEqual(Object.keys(lanesFrom((key) => shuffled[key])), [...LANE_KEYS]);
  });

  test("The finished lanes are Ready For Review and Completed", () => {
    assert.deepEqual(FINISHED_LANES, ["ready_for_review", "completed"]);
  });

  test("finishedOf and totalOf give what the store, the state, the math and the command each gave", () => {
    const all = samples();
    assert.ok(all.length > 1000);
    for (const lanes of all) {
      const now = [finishedOf(lanes), totalOf(lanes)];
      for (const [place, sum] of Object.entries(BEFORE)) {
        assert.deepEqual(now, sum(lanes), `${place}: ${JSON.stringify(lanes)}`);
      }
    }
  });
});
