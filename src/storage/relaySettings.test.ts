import { afterEach, describe, expect, it } from "vitest";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb } from "./db";
import { createCursorStore, loadRoom, saveRoom } from "./relaySettings";

afterEach(async () => {
  await deleteDB(DB_NAME);
});

describe("room settings", () => {
  it("loads an empty room when none is saved", async () => {
    const db = await openPulseDb();
    expect(await loadRoom(db)).toBe("");
    db.close();
  });

  it("round trips the room", async () => {
    const db = await openPulseDb();
    await saveRoom(db, "clinic-7");
    expect(await loadRoom(db)).toBe("clinic-7");
    db.close();
  });
});

describe("createCursorStore", () => {
  it("loads 0 when nothing is saved", async () => {
    const db = await openPulseDb();
    expect(await createCursorStore(db, "r", "alice").load()).toBe(0);
    db.close();
  });

  it("round trips the cursor, also on a new store and a new connection", async () => {
    const db = await openPulseDb();
    await createCursorStore(db, "r", "alice").save(42);
    expect(await createCursorStore(db, "r", "alice").load()).toBe(42);
    db.close();
    const again = await openPulseDb();
    expect(await createCursorStore(again, "r", "alice").load()).toBe(42);
    again.close();
  });

  it("keeps a separate cursor per room and per device", async () => {
    const db = await openPulseDb();
    await createCursorStore(db, "r1", "alice").save(5);
    expect(await createCursorStore(db, "r2", "alice").load()).toBe(0);
    expect(await createCursorStore(db, "r1", "bob").load()).toBe(0);
    await createCursorStore(db, "r2", "alice").save(9);
    expect(await createCursorStore(db, "r1", "alice").load()).toBe(5);
    db.close();
  });

  it("stores the cursor under relayCursor:{room}:{device}", async () => {
    const db = await openPulseDb();
    await createCursorStore(db, "r", "alice").save(3);
    expect((await db.get("settings", "relayCursor:r:alice"))?.value).toBe(3);
    db.close();
  });

  it("loads 0 for a record whose value is not a number", async () => {
    const db = await openPulseDb();
    await db.put("settings", {
      name: "relayCursor:r:alice",
      value: "oops",
    } as unknown as { name: "relayCursor:r:alice"; value: number });
    expect(await createCursorStore(db, "r", "alice").load()).toBe(0);
    db.close();
  });
});
