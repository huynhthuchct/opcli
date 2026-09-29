import { describe, expect, it } from "vitest";
import { taskScheduledOnDate } from "./planner-tasks.js";

describe("taskScheduledOnDate", () => {
  it("includes a task on each date between its start and due dates", () => {
    expect(taskScheduledOnDate({ startDate: "2026-09-28", dueDate: "2026-09-30" }, "2026-09-29")).toBe(true);
  });

  it("uses the available date when only one task date exists", () => {
    expect(taskScheduledOnDate({ startDate: "", dueDate: "2026-09-30" }, "2026-09-30")).toBe(true);
  });
});
