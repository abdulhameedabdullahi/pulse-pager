import { afterEach, describe, expect, it } from "vitest";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb } from "./db";
import { loadFastEscalation, saveFastEscalation } from "./escalationSettings";
import { loadState } from "./state";

afterEach(async () => {
  await deleteDB(DB_NAME);
});

describe("fast escalation setting", () => {
  it("defaults to false when nothing is saved", async () => {
    const db = await openPulseDb();
    expect(await loadFastEscalation(db)).toBe(false);
    db.close();
  });

  it("round trips true and false", async () => {
    const db = await openPulseDb();
    await saveFastEscalation(db, true);
    expect(await loadFastEscalation(db)).toBe(true);
    await saveFastEscalation(db, false);
    expect(await loadFastEscalation(db)).toBe(false);
    db.close();
  });

  it("gives false for an unreadable record", async () => {
    const db = await openPulseDb();
    await db.put("settings", {
      name: "fastEscalation",
      value: "yes",
    } as unknown as { name: "fastEscalation"; value: boolean });
    expect(await loadFastEscalation(db)).toBe(false);
    db.close();
  });

  it("does not break loadState", async () => {
    const db = await openPulseDb();
    await saveFastEscalation(db, true);
    const state = await loadState(db);
    expect(state).toBeDefined();
    db.close();
  });
});
