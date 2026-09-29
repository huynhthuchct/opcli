import { describe, expect, it } from "vitest";
import { aggregateActivityEntries, periodRange } from "./activity.js";

describe("activity periods", () => {
  it("returns a Monday-to-Sunday week", () => {
    expect(periodRange("week", "2026-09-30")).toMatchObject({ from: "2026-09-28", to: "2026-10-04" });
  });

  it("returns the full leap-year month", () => {
    expect(periodRange("month", "2028-02-14")).toMatchObject({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("groups hours by day and task and summarizes empty periods", () => {
    const summary = aggregateActivityEntries([
      { spentOn: "2026-09-28", hours: 1.5, workPackageId: 1, workPackageTitle: "API" },
      { spentOn: "2026-09-28", hours: 2, workPackageId: 1, workPackageTitle: "API" },
      { spentOn: "2026-09-29", hours: 1, workPackageId: 2, workPackageTitle: "UI" },
    ]);
    expect(summary.totalHours).toBe(4.5);
    expect(summary.entryCount).toBe(3);
    expect(summary.loggedDays).toBe(2);
    expect(summary.averageHours).toBe(2.25);
    expect(summary.byDay[0].tasks).toEqual([{ id: 1, title: "API", hours: 3.5 }]);
    expect(aggregateActivityEntries([]).averageHours).toBe(0);
  });
});
