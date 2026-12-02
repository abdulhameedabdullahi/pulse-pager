import { describe, expect, it } from "vitest";
import {
  MAX_ENVELOPE_BYTES,
  validateDevice,
  validateEnvelope,
  validateRoom,
  validateSince,
} from "./validate";

const bytes = (text: string): number => new TextEncoder().encode(text).length;

/** A HELLO envelope whose JSON is exactly `target` bytes, using `unit` for padding. */
function helloOfSize(target: number, unit: string): unknown {
  const make = (device: string) => ({ kind: "HELLO", device });
  const base = bytes(JSON.stringify(make("")));
  const room = target - base;
  const unitBytes = bytes(unit);
  const count = Math.floor(room / unitBytes);
  const rest = room - count * unitBytes;
  const envelope = make(unit.repeat(count) + "a".repeat(rest));
  expect(bytes(JSON.stringify(envelope))).toBe(target);
  return envelope;
}

describe("validateRoom (Requirements 1.1, 1.2)", () => {
  it.each([
    ["5 characters", "abcde"],
    ["33 characters", "a".repeat(33)],
    ["uppercase", "ABCDEF"],
    ["mixed case", "abcDef"],
    ["underscore", "abc_def"],
    ["empty", ""],
    ["space", "abc def"],
  ])("rejects %s", (_name, room) => {
    expect(validateRoom(room)).toEqual({ ok: false, error: "BAD_ROOM" });
  });

  it.each([
    ["6 characters", "abcdef"],
    ["32 characters", "a".repeat(32)],
    ["digits and dashes", "a-1-b-2"],
  ])("accepts %s", (_name, room) => {
    expect(validateRoom(room)).toEqual({ ok: true, value: room });
  });

  it("rejects a value that is not a string", () => {
    expect(validateRoom(123456)).toEqual({ ok: false, error: "BAD_ROOM" });
  });
});

describe("validateDevice (Requirements 2.6, 2.7)", () => {
  it.each([
    ["only spaces", "   "],
    ["empty", ""],
    ["21 characters", "a".repeat(21)],
    ["a tab inside", "a\tb"],
    ["a tab only", "\t"],
    ["DEL", "a\u007fb"],
    ["a C1 control", "a\u0085b"],
    ["star", "*"],
    ["star with spaces", "  *  "],
  ])("rejects %s", (_name, device) => {
    expect(validateDevice(device)).toEqual({ ok: false, error: "BAD_DEVICE" });
  });

  it("accepts 20 characters", () => {
    const device = "a".repeat(20);
    expect(validateDevice(device)).toEqual({ ok: true, value: device });
  });

  it("trims before checking length and returns the trimmed name", () => {
    expect(validateDevice("  " + "a".repeat(20) + "  ")).toEqual({
      ok: true,
      value: "a".repeat(20),
    });
  });

  it("accepts a name that only contains a star among other characters", () => {
    expect(validateDevice("a*")).toEqual({ ok: true, value: "a*" });
  });

  it("counts code points, not UTF-16 units", () => {
    expect(validateDevice("😀".repeat(20)).ok).toBe(true);
    expect(validateDevice("😀".repeat(21)).ok).toBe(false);
  });
});

describe("validateEnvelope size (Requirements 2.8)", () => {
  it("accepts an envelope of exactly 4096 bytes", () => {
    expect(MAX_ENVELOPE_BYTES).toBe(4096);
    expect(validateEnvelope(helloOfSize(4096, "a")).ok).toBe(true);
  });

  it("rejects an envelope of 4097 bytes", () => {
    expect(validateEnvelope(helloOfSize(4097, "a"))).toEqual({
      ok: false,
      error: "ENVELOPE_TOO_LARGE",
    });
  });

  it.each([
    ["2-byte", "é"],
    ["3-byte", "€"],
    ["4-byte", "😀"],
  ])("measures bytes, not characters (%s characters)", (_name, unit) => {
    expect(validateEnvelope(helloOfSize(4096, unit)).ok).toBe(true);
    expect(validateEnvelope(helloOfSize(4097, unit))).toEqual({
      ok: false,
      error: "ENVELOPE_TOO_LARGE",
    });
  });

  it("rejects fewer than 4096 characters that are more than 4096 bytes", () => {
    const device = "€".repeat(1400); // 1400 characters, 4200 bytes
    expect(validateEnvelope({ kind: "HELLO", device })).toEqual({
      ok: false,
      error: "ENVELOPE_TOO_LARGE",
    });
  });

  it("checks shape before size", () => {
    expect(validateEnvelope({ kind: "NOPE", pad: "a".repeat(5000) })).toEqual({
      ok: false,
      error: "BAD_ENVELOPE",
    });
  });
});

describe("validateSince (Requirements 5.6)", () => {
  it.each([
    ["-1", -1],
    ["1.5", 1.5],
    ['"abc"', "abc"],
    ['""', ""],
    ['"-1"', "-1"],
    ['"1.5"', "1.5"],
    ["NaN", NaN],
    ["Infinity", Infinity],
  ])("rejects %s", (_name, since) => {
    expect(validateSince(since)).toEqual({ ok: false, error: "BAD_SINCE" });
  });

  it("treats a missing value as 0", () => {
    expect(validateSince()).toEqual({ ok: true, value: 0 });
    expect(validateSince(undefined)).toEqual({ ok: true, value: 0 });
  });

  it("accepts whole numbers, as numbers or digit strings", () => {
    expect(validateSince(0)).toEqual({ ok: true, value: 0 });
    expect(validateSince("12")).toEqual({ ok: true, value: 12 });
    expect(validateSince(Number.MAX_SAFE_INTEGER)).toEqual({
      ok: true,
      value: Number.MAX_SAFE_INTEGER,
    });
  });

  it("rejects a value above the safe integer range", () => {
    expect(validateSince(Number.MAX_SAFE_INTEGER + 1).ok).toBe(false);
  });
});
