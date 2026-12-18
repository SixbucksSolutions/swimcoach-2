// A project's display: the back link, the name, the hero, the flags, RTR today, the Projection tiles, Work against
// time, Swimlanes and the footer (docs/design.md, section 2.12; contract/page-hooks.md, "A project display").
//
// It draws one milestone as the server gave it, and keeps every value it hands Preact equal from poll to poll when
// nothing changed, so that a steady poll writes nothing (page-hooks.md, "A steady poll").
import type { VNode } from "preact";
import { OVERVIEW } from "../frame/api.ts";
import { Hand } from "../kit/hand.tsx";
import { titleOf } from "../kit/words.ts";
import type { ProjectProps } from "./api.ts";
import {
  barsOf,
  type Chart,
  chartOf,
  flagsOf,
  footOf,
  type Hero,
  heroOf,
  lanesOf,
  type Tile,
  type Tone,
  tilesOf,
  toneOf,
} from "./model.ts";

function HeroPart(props: { readonly hero: Hero; readonly tone: Tone }): VNode {
  const { hero, tone } = props;
  let big: VNode | null = null;
  if (hero.big !== null) {
    let hand: VNode | null = null;
    if (hero.bin !== null) {
      hand = <Hand bin={hero.bin} />;
    }
    big = (
      <div class={`big pk-${tone} at-${hero.bin ?? "none"}`}>
        {hero.big.head}
        <span class="ld">
          {hero.big.last}
          {hand}
        </span>
      </div>
    );
  }
  let heroClass = "hero";
  if (hero.big === null) {
    heroClass = "hero bare";
  }
  return (
    <div class={heroClass}>
      {big}
      <div class="lab">
        {hero.label}
        <b class={`pk-${tone}`}>{hero.call}</b>
      </div>
    </div>
  );
}

function ChartPart(props: { readonly chart: Chart | null; readonly tone: Tone }): VNode {
  const { chart, tone } = props;
  if (chart === null) {
    return <div class="empty">The RTR timeline appears after the second report.</div>;
  }
  let end: VNode | null = null;
  if (chart.end !== null) {
    end = (
      <span class={`end pk-${tone}`} style={`top: ${String(chart.end.at)}%`}>
        {chart.end.text}
      </span>
    );
  }
  return (
    <>
      <div class={`chart pk-${tone}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line
            x1="0"
            x2="100"
            y1={String(chart.one)}
            y2={String(chart.one)}
            stroke-dasharray="4 4"
            vector-effect="non-scaling-stroke"
          />
          <polyline points={chart.points} vector-effect="non-scaling-stroke" />
        </svg>
        <span class="one" style={`top: ${String(chart.one)}%`}>
          1.00
        </span>
        {end}
      </div>
      <div class="xax">
        <span>{chart.start}</span>
        <span>{chart.finish}</span>
      </div>
    </>
  );
}

function TilesPart(props: { readonly tiles: readonly Tile[] }): VNode {
  let tilesClass = "tiles";
  if (props.tiles.length === 1) {
    tilesClass = "tiles one";
  }
  return (
    <div class={tilesClass}>
      {props.tiles.map((tile) => (
        <div key={tile.label} class="tile">
          <small>{tile.label}</small>
          <b>{tile.value}</b>
          <span>{tile.caption}</span>
        </div>
      ))}
    </div>
  );
}

/** The children of a project's section.page, from .back to .foot. */
export function Display(props: ProjectProps): VNode {
  const { page, milestone: m, thresholds } = props;
  const now = page.now();
  const tone = toneOf(m.color);
  const ratio = m.mode === "ratio";
  const hero = heroOf(m, now);
  const flags = flagsOf(m, now);
  const lanes = lanesOf(m);
  let firstShown = true;
  const stack = lanes.map((lane) => {
    let cls = `pl-${lane.tone}`;
    if (lane.count > 0) {
      if (!firstShown) {
        cls = `${cls} gap`;
      }
      firstShown = false;
    }
    return <i key={lane.key} class={cls} style={`flex-grow: ${String(lane.count)}`} />;
  });
  return (
    <>
      <button type="button" class="back" onClick={() => void page.go(OVERVIEW)}>
        ‹ All projects
      </button>
      <h2>{titleOf(m)}</h2>
      <HeroPart hero={hero} tone={tone} />
      {flags.ask === null ? null : (
        <div class="flag me">
          <b>Go to keyboard:</b> {flags.ask}
        </div>
      )}
      {flags.silent === null ? null : <div class="flag st">{flags.silent}</div>}
      {ratio ? <h4>RTR today</h4> : null}
      {ratio ? <ChartPart chart={chartOf(m)} tone={tone} /> : null}
      {ratio ? <h4>Projection</h4> : null}
      {ratio ? <TilesPart tiles={tilesOf(m, thresholds)} /> : null}
      <h4>Work against time</h4>
      <div class={`meter pk-${tone}`}>
        {barsOf(m).map((bar) => {
          let barClass = "bar";
          if (bar.label === "Time") {
            barClass = "bar t";
          }
          return [
            <label key={`${bar.label}-l`}>{bar.label}</label>,
            <div key={`${bar.label}-b`} class={barClass}>
              <i style={`width: ${String(bar.fill)}%`} />
            </div>,
            <div key={`${bar.label}-c`} class="cap">
              <b>{bar.figures}</b> {bar.unit} · {String(bar.percent)}%
            </div>,
          ];
        })}
      </div>
      <h4 class="sl">Swimlanes</h4>
      <ul class="lanes">
        {lanes.map((lane) => (
          <li key={lane.key}>
            <div class="lt">
              <i class={`pl-${lane.tone}`} />
              {lane.name}
              <b>{String(lane.count)}</b>
              <span>{lane.share}</span>
            </div>
            <div class="lbar">
              <i class={`pl-${lane.tone}`} style={`width: ${String(lane.fill)}%`} />
            </div>
          </li>
        ))}
      </ul>
      <div class="stack">{stack}</div>
      <div class="foot">{footOf(m)}</div>
    </>
  );
}
