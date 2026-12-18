// The page's two reloads and their records (UX-154, UX-236). Pure, so Node tests it as it is.
//
// Each reload has a record of its own in session storage: the time it was last made. A reload is allowed at most
// once in 5 minutes per tab for each reason. With no session storage there is no record to stop a loop, so the page
// never reloads.

export type ReloadReason = "signin" | "retired";

/** The page reloads at most once in this long for one reason. */
export const RELOAD_GAP_MS = 5 * 60_000;

const KEYS: { readonly [R in ReloadReason]: string } = {
  signin: "swimcoach.reload.signin",
  retired: "swimcoach.reload.retired",
};

/** The little of Storage the records need. */
export interface RecordStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Whether the page may reload now for `reason`, and if so, records it. `store` reads the session storage where its
 * error is caught: a throw, or a store that cannot be written, is no storage and no reload.
 */
export function claimReload(store: () => RecordStore, reason: ReloadReason, nowMs: number): boolean {
  try {
    const records = store();
    const last = Number(records.getItem(KEYS[reason]));
    if (Number.isFinite(last) && last > 0 && nowMs - last < RELOAD_GAP_MS && nowMs >= last) {
      return false;
    }
    records.setItem(KEYS[reason], String(nowMs));
    return records.getItem(KEYS[reason]) === String(nowMs);
  } catch {
    return false;
  }
}
