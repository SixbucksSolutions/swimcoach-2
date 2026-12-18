// page/project/api.ts — face of `project` (docs/design.md 2.12). A project's display, which the frame draws in its
// section.page.
import type { ComponentType } from "preact";
import type { Milestone, Thresholds } from "../../shared/contract.ts";
import type { PageApi } from "../frame/api.ts";
import { Display } from "./display.tsx";

export interface ProjectProps {
  readonly page: PageApi;
  readonly milestone: Milestone;
  readonly thresholds: Thresholds;
}

/** The children of a project's section.page, from .back to .foot. */
export const ProjectDisplay: ComponentType<ProjectProps> = Display;
