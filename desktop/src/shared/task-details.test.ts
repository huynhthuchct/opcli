import { describe, expect, it } from "vitest";
import { sumLoggedHours } from "./task-details.js";

describe("task detail helpers", () => {
  it("sums logged hours for each work package", () => {
    expect(sumLoggedHours([
      { workPackageId: 10, hours: 1.5 },
      { workPackageId: 10, hours: 2 },
      { workPackageId: 11, hours: 0.5 },
    ])).toEqual({ 10: 3.5, 11: 0.5 });
  });
});
