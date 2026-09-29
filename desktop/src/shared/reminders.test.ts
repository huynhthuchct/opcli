import { describe, expect, it } from "vitest";
import { shouldRemindMissingLogtime, weeklySummary } from "./reminders.js";

describe("desktop reminders", () => {
  it("reminds once after 17:00 when today has no logged time", () => {
    const now = new Date("2026-09-28T17:05:00");
    expect(shouldRemindMissingLogtime(now, [], null)).toBe(true);
    expect(shouldRemindMissingLogtime(now, [], "2026-09-28")).toBe(false);
    expect(shouldRemindMissingLogtime(now, [{ spentOn: "2026-09-28", hours: 0.5 }], null)).toBe(false);
  });

  it("summarizes the Monday-to-Sunday week", () => {
    const summary = weeklySummary([
      { spentOn: "2026-09-28", hours: 3 },
      { spentOn: "2026-09-30", hours: 2.5 },
      { spentOn: "2026-10-04", hours: 1 },
      { spentOn: "2026-10-05", hours: 9 },
    ], new Date("2026-10-04T12:00:00"), 40);
    expect(summary).toEqual({ from: "2026-09-28", to: "2026-10-04", totalHours: 6.5, loggedDays: 3, targetHours: 40, remainingHours: 33.5 });
  });
});
