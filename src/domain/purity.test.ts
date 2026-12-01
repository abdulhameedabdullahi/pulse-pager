import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findForbiddenReferences } from "../test-utils/purityScan";

const domainDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(domainDir, "..");
const FORBIDDEN_DIRS = ["storage", "transport", "ui"];

const files = readdirSync(domainDir)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => path.join(domainDir, f));

/** Reads import specifiers from the original text (strings are not stripped). */
function importSpecifiers(source: string): string[] {
  const patterns = [
    /\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  return patterns.flatMap((re) => [...source.matchAll(re)].map((m) => m[1] ?? ""));
}

function forbiddenImport(file: string, spec: string): boolean {
  let resolved: string;
  if (spec.startsWith(".")) {
    resolved = path.resolve(path.dirname(file), spec);
  } else if (/^\/?src\//.test(spec)) {
    resolved = path.resolve(srcDir, spec.replace(/^\/?src\//, ""));
  } else {
    return false;
  }
  const rel = path.relative(srcDir, resolved).split(path.sep);
  return FORBIDDEN_DIRS.includes(rel[0] ?? "");
}

describe("P8: domain purity", () => {
  it("scans at least one domain file", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [path.basename(f), f]))(
    "%s has no forbidden references",
    (_name, file) => {
      expect(findForbiddenReferences(readFileSync(file, "utf8"))).toEqual([]);
    },
  );

  it.each(files.map((f) => [path.basename(f), f]))(
    "%s has no imports from storage, transport or ui",
    (_name, file) => {
      const bad = importSpecifiers(readFileSync(file, "utf8")).filter((s) =>
        forbiddenImport(file, s),
      );
      expect(bad).toEqual([]);
    },
  );
});
