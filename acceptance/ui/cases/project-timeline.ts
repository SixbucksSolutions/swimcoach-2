// Project display checks: the RTR today chart (ledger UX-271), the first section under the hero.
import assert from "node:assert/strict";
import type { UiCase } from "../types.ts";
import {
  boxOf,
  clockText,
  edit,
  find,
  plain,
  showProject,
  style,
  token,
} from "./project-support.ts";

const CHART_HEIGHT_PX = 150;
const OVERNIGHT_SECONDS = 30 * 3600;

export const timelineCases: UiCase[] = [
  {
    ids: ["UX-271"],
    title:
      "RTR today is a line chart from the first sample to the last, over midnight too, with a dashed line at 1.00 and both times",
    async run(ctx) {
      const body = ctx.example("afternoon");
      const display = await showProject(ctx, body, "FGA T04");
      const heading = display.locator("h4", { hasText: "RTR today" });
      assert.equal(await heading.count(), 1);
      const chart = display.locator(".chart");
      assert.ok(await chart.isVisible());
      assert.ok(Math.abs((await boxOf(chart)).height - CHART_HEIGHT_PX) <= 1);
      const spark = find(body, "FGA T04").spark as [number, number][];
      const points = (await display.locator(".chart polyline").getAttribute("points")) ?? "";
      assert.equal(points.trim().split(/\s+/u).length, spark.length, "One point per sample.");
      const dashes = (await display.locator(".chart line").getAttribute("stroke-dasharray")) ?? "";
      assert.ok(dashes.length > 0, "The 1.00 line is dashed.");
      assert.equal(await plain(display.locator(".chart span.one")), "1.00");
      const times = await display.locator(".xax span").allTextContents();
      assert.deepEqual(times, [clockText(spark[0]?.[0] ?? 0), clockText(spark.at(-1)?.[0] ?? 0)]);
      assert.equal(
        await style(display.locator(".chart polyline"), "stroke"),
        await token(ctx.page, "--ok"),
      );
      // A block that began 30 h before its newest sample: the line and its first time reach back there.
      const overnight = edit(body, "FGA T04", (m) => {
        const line = m.spark as [number, number][];
        m.spark = [[(line.at(-1)?.[0] ?? 0) - OVERNIGHT_SECONDS, 0.8], ...line];
        m.first_report_at = (m.spark as [number, number][])[0]?.[0];
      });
      const long = await showProject(ctx, overnight, "FGA T04");
      const drawn = (await long.locator(".chart polyline").getAttribute("points")) ?? "";
      assert.equal(drawn.trim().split(/\s+/u).length, spark.length + 1, "No sample is cut off.");
      const ends = find(overnight, "FGA T04").spark as [number, number][];
      assert.deepEqual(
        await long.locator(".xax span").allTextContents(),
        [clockText(ends[0]?.[0] ?? 0), clockText(ends.at(-1)?.[0] ?? 0)],
        "The first time is the day before's.",
      );
    },
  },
];
