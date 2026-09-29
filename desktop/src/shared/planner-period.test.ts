import { describe, expect, it } from "vitest";
import { plannerWeekStart } from "./planner-period.js";

describe("plannerWeekStart", () => {
  it("returns Monday for any anchor date", () => {
    expect(plannerWeekStart("2026-09-30")).toBe("2026-09-28");
  });
});
