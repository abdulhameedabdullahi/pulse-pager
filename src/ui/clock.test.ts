import { afterEach, describe, expect, it, vi } from "vitest";
import { formatTime, newId, newRoomCode, now, overrideClock } from "./clock";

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

// Requirements 12.2, 12.3
describe("newRoomCode", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns 8 characters from a-z and 0-9", () => {
    for (let i = 0; i < 200; i++) expect(newRoomCode()).toMatch(/^[a-z0-9]{8}$/);
  });

  it("overrideClock fixes the code and restore puts it back", () => {
    const restore = overrideClock({ roomCode: () => "fixed123" });
    expect(newRoomCode()).toBe("fixed123");
    restore();
    expect(newRoomCode()).not.toBe("fixed123");
  });

  it("drops bytes of 252 or more", () => {
    // 255 and 252 are dropped; 0 -> a, 35 -> 9, 36 -> a, 251 -> 251 % 36 = 35 -> 9
    const feed = [255, 252, 0, 35, 36, 251, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    vi.stubGlobal("crypto", {
      getRandomValues: (a: Uint8Array) => {
        feed.forEach((v, i) => (a[i] = v));
        return a;
      },
    });
    expect(newRoomCode()).toBe("a9a9bcde");
  });

  it("falls back to Math.random without crypto", () => {
    vi.stubGlobal("crypto", undefined);
    expect(newRoomCode()).toMatch(/^[a-z0-9]{8}$/);
  });
});
