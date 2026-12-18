// The page's composition (docs/design.md, section 2.17): every part installed once, then the frame drawn and the
// poll started, all before DOMContentLoaded, so that #warn is there by then. The overview is handed the frame's
// #pages and #warn here, the one place that reads them from index.html for another part.
import { installAlerts } from "./alerts/api.ts";
import { installAwake } from "./awake/api.ts";
import { installDepartures } from "./departed/api.ts";
import { createFrame } from "./frame/frame.tsx";
import { createOverviewMotion } from "./motion/api.ts";
import { installOverview } from "./overview/api.ts";
import { ProjectDisplay } from "./project/api.ts";

function byId(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(`index.html has no #${id}.`);
  }
  return found;
}

const frame = createFrame();
installAwake(frame.page);
const alerts = installAlerts(frame.page);
const departures = installDepartures(frame.page);
const motion = createOverviewMotion();
const { Overview } = installOverview(frame.page, motion, { pages: byId("pages"), warn: byId("warn") });
frame.start({ alerts, departures, motion, Overview, ProjectDisplay });
