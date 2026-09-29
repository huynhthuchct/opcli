import { describe, expect, it } from "vitest";
import { parseTaskIdFromBranch, secondsBetween } from "./repo-time.js";

describe("repository time tracking", () => {
  it("maps op branches to task IDs", () => {
    expect(parseTaskIdFromBranch("op-80282")).toBe(80282);
    expect(parseTaskIdFromBranch("feature/op-80282-fix")).toBe(null);
    expect(parseTaskIdFromBranch("main")).toBe(null);
  });

  it("calculates non-negative elapsed seconds", () => {
    expect(secondsBetween("2026-09-28T08:00:00.000Z", "2026-09-28T10:30:00.000Z")).toBe(9000);
    expect(secondsBetween("2026-09-28T10:00:00.000Z", "2026-09-28T08:00:00.000Z")).toBe(0);
  });
});
