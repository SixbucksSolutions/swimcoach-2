// page/awake/api.ts — face of `awake` (docs/design.md 2.14). The screen wake lock.
import type { PageApi } from "../frame/api.ts";
import { createAwake, type LockApi } from "./awake.ts";

/** Called once at start. Listens to page.onGesture and page.onVisible. */
export function installAwake(page: PageApi): void {
  const awake = createAwake({
    capped: page.device !== "tablet",
    hidden: () => page.hidden(),
    // Read at the time of use, and looked at for its value: a browser without wake locks gives undefined
    // (page-hooks.md, "Browser calls the suite replaces").
    wakeLock: () => (navigator as { readonly wakeLock?: unknown }).wakeLock as LockApi | null | undefined,
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
  page.onGesture(() => awake.gesture());
  page.onVisible((visible) => awake.visible(visible));
}
