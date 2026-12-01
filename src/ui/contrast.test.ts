import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, PAIR_LIST, SEED } from "./contrast";

// Requirements 6.1, 6.2, 6.3, 6.5
const uiDir = path.dirname(fileURLToPath(import.meta.url));
const ratio = (text: keyof typeof SEED, background: keyof typeof SEED) =>
  contrastRatio(SEED[text], SEED[background]);

describe("contrast", () => {
  it.each(PAIR_LIST.map((p) => [`${p.text} on ${p.background}`, p] as const))(
    "%s has a ratio of at least 4.5",
    (_name, p) => {
      expect(ratio(p.text, p.background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each([
    ["lcd", "night", 14.6],
    ["muted", "night", 6.9],
    ["alert", "night", 6.2],
    ["night", "alert", 6.2],
  ] as const)("%s on %s is about %d", (text, background, expected) => {
    expect(Math.abs(ratio(text, background) - expected)).toBeLessThan(0.15);
  });

  it("does not list alert on lcd or muted on lcd", () => {
    const has = (t: string, b: string) => PAIR_LIST.some((p) => p.text === t && p.background === b);
    expect(has("alert", "lcd")).toBe(false);
    expect(has("muted", "lcd")).toBe(false);
  });

  it("tokens.css hex values equal SEED", () => {
    const tokens = readFileSync(path.join(uiDir, "styles/tokens.css"), "utf8");
    for (const [name, hex] of Object.entries(SEED)) {
      const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokens);
      expect(match?.[1]?.toLowerCase()).toBe(hex);
    }
  });
});
