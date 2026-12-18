// page/alerts/api.ts — face of `alerts` (docs/design.md 2.13). What a new ask is, the bell, the chime, the jump to the
// overview and the tab's title.
import type { ComponentType } from "preact";
import type { PageApi } from "../frame/api.ts";
import { createAlerts } from "./alerts.tsx";

export interface Alerts {
  /** #snd, which the frame draws as the Status line's third part. */
  readonly Bell: ComponentType<Record<string, never>>;
}

/** Called once, before the first poll. Listens to page.onGoodPoll and page.onGesture; sets document.title. */
export function installAlerts(page: PageApi): Alerts {
  return createAlerts(page);
}
