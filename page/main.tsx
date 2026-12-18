// The page's composition (docs/design.md, section 2.17): every part installed once, then the frame drawn and the
// poll started, all before DOMContentLoaded, so that #warn is there by then.
import { installAlerts } from "./alerts/api.ts";
import { installAwake } from "./awake/api.ts";
import { installDepartures } from "./departed/api.ts";
import { createFrame } from "./frame/frame.tsx";
import { createOverviewMotion } from "./motion/api.ts";
import { Overview } from "./overview/api.ts";
import { ProjectDisplay } from "./project/api.ts";

const frame = createFrame();
installAwake(frame.page);
const alerts = installAlerts(frame.page);
const departures = installDepartures(frame.page);
const motion = createOverviewMotion();
frame.start({ alerts, departures, motion, Overview, ProjectDisplay });
