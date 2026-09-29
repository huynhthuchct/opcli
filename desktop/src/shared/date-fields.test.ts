import { describe, expect, it } from "vitest";
import { applyDateAutofill, todayDateValue } from "./date-fields.js";

describe("date field helpers", () => {
  it("returns today's local date in input format", () => {
    expect(todayDateValue(new Date(2026, 8, 28))).toBe("2026-09-28");
  });

  it("fills today only when autofill is enabled", () => {
    expect(applyDateAutofill("", true, "2026-09-28")).toBe("2026-09-28");
    expect(applyDateAutofill("2026-09-27", true, "2026-09-28")).toBe("2026-09-27");
    expect(applyDateAutofill("", false, "2026-09-28")).toBe("");
  });
});
