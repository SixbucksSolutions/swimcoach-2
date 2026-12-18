// page/project/api.ts — face. A stub by T02-S06; built by T03-S04.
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
