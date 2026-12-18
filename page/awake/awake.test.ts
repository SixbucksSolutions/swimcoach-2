// The screen wake lock, given a stand-in browser (UX-213 on the phone, UX-217 on the iPad).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type AwakeBrowser, createAwake, IDLE_MS, type LockApi, type Sentinel } from "./awake.ts";

const MINUTE_MS = 60 * 1000;

/** A browser whose clock moves only by hand, and whose wake lock counts what is asked and held. */
class Browser implements AwakeBrowser {
  capped: boolean;
  hiddenNow = false;
  granting = true;
  lockApi: "present" | "missing" | "throws" = "present";
  asked = 0;
  held = 0;
  private time = 0;
  private timers = new Map<number, { at: number; run: () => void }>();
  private next = 1;
  private locks: Lock[] = [];

  constructor(capped: boolean) {
    this.capped = capped;
  }

  hidden(): boolean {
    return this.hiddenNow;
  }

  wakeLock(): LockApi | undefined {
    if (this.lockApi === "missing") {
      return undefined;
    }
    if (this.lockApi === "throws") {
      return {
        request: () => {
          throw new Error("No.");
        },
      };
    }
    return {
      request: () => {
        this.asked += 1;
        if (!this.granting || this.hiddenNow) {
          return Promise.reject(new Error("Refused"));
        }
        const lock = new Lock(this);
        this.locks.push(lock);
        return Promise.resolve(lock);
      },
    };
  }

  setTimeout(run: () => void, ms: number): unknown {
    const id = this.next++;
    this.timers.set(id, { at: this.time + ms, run });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  /** Moves the clock on, firing each due timer once, then lets the promises settle. */
  async jump(minutes: number): Promise<void> {
    this.time += minutes * MINUTE_MS;
    for (const [id, timer] of [...this.timers]) {
      if (timer.at <= this.time) {
        this.timers.delete(id);
        timer.run();
      }
    }
    await settle();
  }

  /** The page leaves view or comes back; the browser drops every lock as it leaves. */
  show(visible: boolean): void {
    this.hiddenNow = !visible;
    if (!visible) {
      for (const lock of this.locks) {
        lock.release();
      }
    }
  }
}

class Lock extends EventTarget implements Sentinel {
  released = false;
  private readonly browser: Browser;

  constructor(browser: Browser) {
    super();
    this.browser = browser;
    browser.held += 1;
  }

  release(): Promise<void> {
    if (!this.released) {
      this.released = true;
      this.browser.held -= 1;
      this.dispatchEvent(new Event("release"));
    }
    return Promise.resolve();
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
}

describe("The wake lock on the phone (UX-213)", () => {
  it("holds the lock from the load until 30 minutes after the last gesture, then lets go until a gesture", async () => {
    const browser = new Browser(true);
    const awake = createAwake(browser);
    await settle();
    assert.equal(browser.held, 1, "Held on load.");
    await browser.jump(29);
    assert.equal(browser.held, 1, "Held 29 minutes after the load.");
    awake.gesture();
    await browser.jump(29);
    assert.equal(browser.held, 1, "Held 29 minutes after a gesture.");
    await browser.jump(2);
    assert.equal(browser.held, 0, "Let go 31 minutes after it.");
    await browser.jump(60);
    assert.equal(browser.held, 0, "Not taken again by itself.");
    awake.gesture();
    await settle();
    assert.equal(browser.held, 1, "Taken again on a gesture.");
    assert.equal(browser.asked, 2);
  });

  it("takes the lock again on a return to view, and starts the 30 minutes over", async () => {
    const browser = new Browser(true);
    const awake = createAwake(browser);
    await browser.jump(31);
    assert.equal(browser.held, 0);
    browser.show(false);
    awake.visible(false);
    await settle();
    assert.equal(browser.held, 0, "Not asked for out of view.");
    browser.show(true);
    awake.visible(true);
    await settle();
    assert.equal(browser.held, 1, "Taken again on the return.");
    await browser.jump(29);
    assert.equal(browser.held, 1, "The 30 minutes started over.");
    await browser.jump(2);
    assert.equal(browser.held, 0);
  });

  it("asks once, not again while a lock is held", async () => {
    const browser = new Browser(true);
    const awake = createAwake(browser);
    awake.gesture();
    awake.gesture();
    await settle();
    awake.gesture();
    awake.visible(true);
    await settle();
    assert.deepEqual([browser.asked, browser.held], [1, 1]);
  });

  it("lets go of a lock granted after the 30 minutes ran out", async () => {
    const browser = new Browser(true);
    createAwake(browser);
    await browser.jump(31);
    assert.deepEqual([browser.asked, browser.held], [1, 0]);
  });

  it("gets a refusal with no error, and asks again on a gesture", async () => {
    const browser = new Browser(true);
    browser.granting = false;
    const awake = createAwake(browser);
    await settle();
    assert.deepEqual([browser.asked, browser.held], [1, 0], "Refused.");
    browser.granting = true;
    awake.gesture();
    await settle();
    assert.deepEqual([browser.asked, browser.held], [2, 1], "Granted on the gesture.");
  });

  it("does nothing in a browser without wake locks, or whose request throws", async () => {
    for (const lockApi of ["missing", "throws"] as const) {
      const browser = new Browser(true);
      browser.lockApi = lockApi;
      const awake = createAwake(browser);
      awake.gesture();
      awake.visible(true);
      await browser.jump(31);
      assert.equal(browser.held, 0, lockApi);
    }
  });

  it("does not ask while the page is out of view", async () => {
    const browser = new Browser(true);
    browser.hiddenNow = true;
    const awake = createAwake(browser);
    awake.gesture();
    await settle();
    assert.equal(browser.asked, 0);
  });
});

describe("The wake lock on the iPad (UX-217)", () => {
  it("holds one lock for as long as the page is in view, touched or not, and again on each return", async () => {
    const browser = new Browser(false);
    const awake = createAwake(browser);
    await browser.jump(31);
    await browser.jump(149);
    assert.deepEqual([browser.asked, browser.held], [1, 1], "One lock, held for three hours.");
    browser.show(false);
    awake.visible(false);
    await settle();
    assert.equal(browser.held, 0, "Dropped by the browser as the page left view.");
    browser.show(true);
    awake.visible(true);
    await settle();
    assert.equal(browser.held, 1, "Taken again on the return.");
    assert.equal(IDLE_MS, 30 * MINUTE_MS);
  });
});
