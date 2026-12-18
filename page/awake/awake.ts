// The screen wake lock (docs/design.md, section 2.14; UX-213, UX-217), with the browser given to it, so Node tests it
// as it is. page/awake/api.ts gives it the real browser.

/** How long after the load, the last gesture or the last return to view a capped device holds the lock (UX-213). */
export const IDLE_MS = 30 * 60 * 1000;

/** The held lock: a WakeLockSentinel, or the suite's stand-in for one. */
export interface Sentinel {
  /** True once the lock is gone. The page looks at it too, in case no release event came. */
  readonly released?: boolean;
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
}

/** What `navigator.wakeLock` is, where it is anything. */
export interface LockApi {
  request(type: "screen"): Promise<Sentinel>;
}

export interface AwakeBrowser {
  /**
   * True on the phone and the laptop, whose lock lets go 30 minutes after the last gesture (UX-213); false on the iPad,
   * which holds it for as long as the page is in view (UX-217).
   */
  readonly capped: boolean;
  /** Whether the page is out of view, read at the time of the call. */
  hidden(): boolean;
  /** `navigator.wakeLock`, read at the time of use: a browser without wake locks gives undefined. */
  wakeLock(): LockApi | null | undefined;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Awake {
  /** A tap, a swipe or a key press: on a capped device the 30 minutes start over, and the lock is taken if it is not held. */
  gesture(): void;
  /** The page came into view or left it. A return to view does what a gesture does. */
  visible(visible: boolean): void;
}

function letGoOf(lock: Sentinel): void {
  try {
    Promise.resolve(lock.release()).catch(() => undefined);
  } catch {
    // A lock that cannot be let go of is gone as far as the page is concerned.
  }
}

/** Takes the lock at once, where it is wanted, and keeps it as UX-213 and UX-217 say. */
export function createAwake(browser: AwakeBrowser): Awake {
  let held: Sentinel | null = null;
  let asking = false;
  let fresh = true;
  let timer: unknown = null;

  const wanted = (): boolean => !browser.hidden() && (!browser.capped || fresh);

  function letGo(): void {
    const lock = held;
    held = null;
    if (lock !== null) {
      letGoOf(lock);
    }
  }

  function startOver(): void {
    fresh = true;
    if (!browser.capped) {
      return;
    }
    if (timer !== null) {
      browser.clearTimeout(timer);
    }
    timer = browser.setTimeout(() => {
      timer = null;
      fresh = false;
      letGo();
    }, IDLE_MS);
  }

  function ask(): void {
    if (held?.released === true) {
      held = null;
    }
    if (held !== null || asking || !wanted()) {
      return;
    }
    let asked: Promise<Sentinel>;
    try {
      const lockApi = browser.wakeLock();
      if (lockApi === null || lockApi === undefined || typeof lockApi.request !== "function") {
        return;
      }
      asked = Promise.resolve(lockApi.request("screen"));
    } catch {
      return;
    }
    asking = true;
    asked.then(
      (lock) => {
        asking = false;
        if (!wanted()) {
          letGoOf(lock);
          return;
        }
        held = lock;
        lock.addEventListener("release", () => {
          if (held === lock) {
            held = null;
          }
        });
      },
      () => {
        // A refusal (iOS Low Power Mode, for one) leaves the page as it is, with no message; a gesture asks again.
        asking = false;
      },
    );
  }

  startOver();
  ask();

  return {
    gesture(): void {
      startOver();
      ask();
    },
    visible(visible: boolean): void {
      if (visible) {
        startOver();
        ask();
      }
    },
  };
}
