// page/alerts/api.ts — face. A stub by T02-S06; built by T03-S05.
import type { ComponentType } from "preact";
import type { PageApi } from "../frame/api.ts";

export interface Alerts {
  /** #snd, which the frame draws as the Status line's third part. */
  readonly Bell: ComponentType<Record<string, never>>;
}

/** Called once, before the first poll. Listens to page.onGoodPoll and page.onGesture; sets document.title. */
export function installAlerts(_page: PageApi): Alerts {
  return { Bell: () => null };
}
