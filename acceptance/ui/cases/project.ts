// Project display checks (MVP-11 B owns this file; t5-interfaces.md). The cases live in the
// project-*.ts files beside it, split by display part so each file stays under Biome's length limit.
import type { UiCase } from "../types.ts";
import { chartCases } from "./project-chart.ts";
import { departedCases } from "./project-departed.ts";
import { projectEdgeCases } from "./project-edges.ts";
import { heroCases } from "./project-hero.ts";
import { homeCases } from "./project-home.ts";
import { laneCases } from "./project-lanes.ts";
import { navCases } from "./project-nav.ts";
import { sectionCases } from "./project-sections.ts";
import { smallCases } from "./project-small.ts";
import { timelineCases } from "./project-timeline.ts";

export const projectCases: UiCase[] = [
  ...heroCases,
  ...timelineCases,
  ...sectionCases,
  ...laneCases,
  ...navCases,
  ...homeCases,
  ...departedCases,
  ...smallCases,
  ...chartCases,
  ...projectEdgeCases,
];
