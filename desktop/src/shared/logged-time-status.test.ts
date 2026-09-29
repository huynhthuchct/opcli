import { describe, expect, it } from "vitest";
import { loggedTimeStatus } from "./logged-time-status.js";

describe("loggedTimeStatus", () => {
  it("marks tasks with no logged time red", () => {
    expect(loggedTimeStatus(0)).toBe("red");
  });

  it("marks tasks below eight hours yellow", () => {
    expect(loggedTimeStatus(7.99)).toBe("yellow");
  });

  it("marks tasks at or above eight hours green", () => {
    expect(loggedTimeStatus(8)).toBe("green");
  });
});
