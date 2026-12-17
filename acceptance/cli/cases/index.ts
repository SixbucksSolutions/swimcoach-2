// Every case, worst consequence first. The time-out case is early, so that its 15 s pass while the
// others run.
import type { CliCase } from "../types.ts";
import { exitCases } from "./exits.ts";
import { formCases } from "./forms.ts";
import { inputCases } from "./input.ts";
import { secretCases } from "./secret.ts";
import { serviceCases } from "./service.ts";
import { shellCases } from "./shells.ts";
import { usageCases } from "./usage.ts";

const cases: CliCase[] = [
  ...exitCases,
  ...secretCases,
  ...usageCases,
  ...formCases,
  ...inputCases,
  ...serviceCases,
  ...shellCases,
];

export { cases };
