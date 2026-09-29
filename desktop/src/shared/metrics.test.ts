import { describe, expect, it } from "vitest";
import { aggregateActivity, normalizePlannerBlock, paginate, recommendLogTime, shouldRemind } from "./metrics.js";

describe("desktop time metrics", () => {
  it("aggregates entries by local day and task", () => {
    const result = aggregateActivity([
      { spentOn: "2026-09-28", hours: 2, workPackageId: 1, workPackageTitle: "API" },
      { spentOn: "2026-09-28", hours: 1.5, workPackageId: 1, workPackageTitle: "API" },
      { spentOn: "2026-09-29", hours: 3, workPackageId: 2, workPackageTitle: "UI" },
    ]);
    expect(result.totalHours).toBe(6.5);
    expect(result.byDay).toEqual([
      { date: "2026-09-28", hours: 3.5 },
      { date: "2026-09-29", hours: 3 },
    ]);
    expect(result.byTask[0]).toMatchObject({ id: 1, title: "API", hours: 3.5 });
  });

  it("recommends remaining expected hours without going below zero", () => {
    expect(recommendLogTime(8, 3.5, 17)).toMatchObject({ hours: 4.5, reason: "below-target" });
    expect(recommendLogTime(8, 9, 17)).toMatchObject({ hours: 0, reason: "on-target" });
  });

  it("normalizes planner ranges and only reminds below the configured target", () => {
    expect(normalizePlannerBlock({ id: "x", date: "2026-09-28", start: 542, end: 601, title: "Focus" })).toMatchObject({ start: 540, end: 600 });
    expect(shouldRemind(true, 6, 8)).toBe(true);
    expect(shouldRemind(true, 8, 8)).toBe(false);
    expect(shouldRemind(false, 0, 8)).toBe(false);
  });

  it("paginates collections with stable page bounds", () => {
    expect(paginate([1, 2, 3, 4, 5], 2, 2)).toEqual({ items: [3, 4], page: 2, pageCount: 3, total: 5 });
    expect(paginate([1, 2], 9, 2)).toEqual({ items: [1, 2], page: 1, pageCount: 1, total: 2 });
  });
});
