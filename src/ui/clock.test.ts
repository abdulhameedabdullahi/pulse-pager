import { describe, expect, it } from "vitest";
import { formatTime, newId, now, overrideClock } from "./clock";

// Requirements 5.1, 5.4
describe("clock", () => {
  it("overrideClock replaces now() and newId(), and restore puts them back", () => {
    const restore = overrideClock({ now: () => 42, newId: () => "fixed-id" });
    expect(now()).toBe(42);
    expect(newId()).toBe("fixed-id");
    restore();
    expect(now()).not.toBe(42);
    expect(newId()).not.toBe("fixed-id");
  });

  it("can override one function and leave the other alone", () => {
    const restore = overrideClock({ now: () => 7 });
    expect(now()).toBe(7);
    expect(newId()).not.toBe("");
    restore();
  });

  it("restores nested overrides in reverse order", () => {
    const restoreA = overrideClock({ now: () => 1 });
    const restoreB = overrideClock({ now: () => 2 });
    expect(now()).toBe(2);
    restoreB();
    expect(now()).toBe(1);
    restoreA();
    expect(now()).toBeGreaterThan(2);
  });

  it("formatTime returns a time string", () => {
    expect(formatTime(Date.UTC(2024, 0, 1, 14, 5))).toMatch(/\d{1,2}\D\d{2}/);
  });
});
