// @vitest-environment node
// Validates: Requirements 8.1, 8.2, 8.3, 8.4
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const ALLOWED = "api/_store.ts";
const VAR_NAMES = /(?:UPSTASH_REDIS_REST|KV_REST_API)_(URL|TOKEN)/;
const ENV_READ = /(process\.env|import\.meta\.env)/;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const isTest = (path: string): boolean => /\.test\.tsx?$/.test(path);

describe("relay secrets", () => {
  it("only api/_store.ts reads the Upstash variables from the environment", () => {
    const files = [...walk(join(ROOT, "src")), ...walk(join(ROOT, "api"))]
      .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f) && !isTest(f))
      .map((f) => relative(ROOT, f).split("\\").join("/"));
    expect(files).toContain(ALLOWED);

    const offenders = files.filter((f) => {
      if (f === ALLOWED) return false;
      const text = readFileSync(join(ROOT, f), "utf8");
      return VAR_NAMES.test(text) && ENV_READ.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it(".env.example lists all four credential variables with empty values", () => {
    const lines = readFileSync(join(ROOT, ".env.example"), "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim() !== "" && !l.startsWith("#"));
    expect(lines).toEqual([
      "UPSTASH_REDIS_REST_URL=",
      "UPSTASH_REDIS_REST_TOKEN=",
      "KV_REST_API_URL=",
      "KV_REST_API_TOKEN=",
    ]);
  });
});
