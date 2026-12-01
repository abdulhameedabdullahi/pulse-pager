// Runs Vitest for files under src/domain only.
// Exits with Vitest's exit code, so any failure is non-zero.
// Used by .kiro/hooks/domain-tests.json after tool use.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vitest = join(root, "node_modules", "vitest", "vitest.mjs");

if (!existsSync(vitest)) {
  console.error("Vitest is not installed. Run `npm install` first.");
  process.exit(1);
}

// Run Vitest with the current Node binary, so no shell or npx is involved.
// --passWithNoTests keeps the hook green until src/domain has tests.
const result = spawnSync(
  process.execPath,
  [vitest, "run", "src/domain", "--passWithNoTests"],
  { cwd: root, stdio: "inherit" },
);

if (result.error) {
  console.error(`Could not start Vitest: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
