import type { PulseDatabase } from "./db";

/** Returns whether fast escalation is on. Missing, unreadable or failed reads give false. */
export async function loadFastEscalation(db: PulseDatabase): Promise<boolean> {
  try {
    const record = await db.get("settings", "fastEscalation");
    if (
      record &&
      record.name === "fastEscalation" &&
      typeof record.value === "boolean"
    ) {
      return record.value;
    }
  } catch {
    // Use the default: off.
  }
  return false;
}

/** Saves the fast escalation setting. Rejects if the write fails. */
export async function saveFastEscalation(
  db: PulseDatabase,
  on: boolean,
): Promise<void> {
  await db.put("settings", { name: "fastEscalation", value: on });
}
