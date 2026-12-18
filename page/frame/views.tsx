// What the frame draws with Preact: the Status line, the strip of displays and the dots (page-hooks.md, "The Status
// line" and "The displays"). Each draws what it is given, and the frame decides when.
import type { ComponentType, JSX } from "preact";
import type { StateBody } from "../../shared/contract.ts";
import type { Alerts } from "../alerts/api.ts";
import type { Departures, DisplayEntry } from "../departed/api.ts";
import type { OverviewMotion } from "../motion/api.ts";
import type { OverviewProps } from "../overview/api.ts";
import type { ProjectProps } from "../project/api.ts";
import type { DisplayKey, PageApi } from "./api.ts";
import { healthWord } from "./health.ts";
import { dotViews, sectionClass } from "./strip.ts";

/** The parts the frame draws, from their faces. */
export interface Parts {
  readonly alerts: Alerts;
  readonly departures: Departures;
  readonly motion: OverviewMotion;
  readonly Overview: ComponentType<OverviewProps>;
  readonly ProjectDisplay: ComponentType<ProjectProps>;
}

/**
 * The mark and the wordmark; the waiting health box; and the bell. A tap anywhere on the h1 goes home: on the mark,
 * the wordmark, or the gap between them, as a click there does on 1.0 (measured, localswim #0147).
 */
export function StatusLine(props: { readonly Bell: Alerts["Bell"]; readonly home: () => void }): JSX.Element {
  const { Bell, home } = props;
  return (
    <>
      <h1 onClick={home}>
        <span id="brand" />
        <span class="word">
          swim<span>coach</span>
        </span>
      </h1>
      <div id="health" class="waiting">
        <i />
        <b>{healthWord("waiting")}</b>
        <span />
      </div>
      <Bell />
    </>
  );
}

interface StripProps {
  readonly parts: Parts;
  readonly page: PageApi;
  readonly entries: readonly DisplayEntry[];
  readonly body: StateBody | null;
}

/** One section.page for each display: the overview, or a milestone's display under its departed notice. */
export function Strip(props: StripProps): JSX.Element {
  const { parts, page, entries, body } = props;
  const { Overview, ProjectDisplay, departures, motion } = parts;
  return (
    <>
      {entries.map((entry) => (
        <section key={entry.key} class={sectionClass(entry)}>
          {entry.milestone === null ? (
            body !== null && <Overview page={page} body={body} motion={motion} />
          ) : (
            <>
              <departures.Notice entry={entry} />
              {body !== null && (
                <ProjectDisplay page={page} milestone={entry.milestone} thresholds={body.thresholds} />
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}

interface DotsProps {
  readonly entries: readonly DisplayEntry[];
  readonly lit: number;
  readonly tap: (key: DisplayKey) => void;
}

/** One dot for each display, in the same order. */
export function Dots(props: DotsProps): JSX.Element {
  const { entries, lit, tap } = props;
  return (
    <>
      {dotViews(entries, lit).map((dot) => (
        <button key={dot.key} type="button" class={dot.className} aria-label={dot.label} onClick={() => tap(dot.key)}>
          <i />
        </button>
      ))}
    </>
  );
}
