import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Requirements 5.1, 18.1, 18.2, 18.5
const uiDir = path.dirname(fileURLToPath(import.meta.url));

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
}

const read = (rel: string) => readFileSync(path.join(uiDir, rel), "utf8");

describe("shell", () => {
  const sources = listFiles(uiDir).filter(
    (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f),
  );

  it("scans the ui source files", () => {
    expect(sources.length).toBeGreaterThan(3);
  });

  it.each(["Date.now", "new Date(", "Math.random"])(
    "no ui file other than clock.ts contains %s",
    (needle) => {
      const offenders = sources
        .filter((f) => path.basename(f) !== "clock.ts")
        .filter((f) => readFileSync(f, "utf8").includes(needle))
        .map((f) => path.relative(uiDir, f));
      expect(offenders).toEqual([]);
    },
  );

  it("app.css sets the 44px touch target and :focus-visible", () => {
    const tokens = read("styles/tokens.css");
    const app = read("styles/app.css");
    expect(tokens).toMatch(/--target:\s*44px/);
    expect(app).toMatch(/min-height:\s*var\(--target\)/);
    expect(app).toMatch(/min-width:\s*var\(--target\)/);
    expect(app).toContain(":focus-visible");
  });

  it("tokens.css has the seed hex values", () => {
    const tokens = read("styles/tokens.css").toLowerCase();
    for (const hex of ["#0d1210", "#b6f2a0", "#ff5a4f", "#8aa293"]) {
      expect(tokens).toContain(hex);
    }
  });
});
