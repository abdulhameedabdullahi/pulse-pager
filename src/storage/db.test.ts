import { afterEach, describe, expect, it } from "vitest";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb } from "./db";

afterEach(async () => {
  await deleteDB(DB_NAME);
});

describe("openPulseDb", () => {
  it("creates the messages and settings stores with the right key paths", async () => {
    const db = await openPulseDb();
    expect(db.name).toBe("pulse");
    expect([...db.objectStoreNames].sort()).toEqual(["messages", "settings"]);
    const tx = db.transaction(["messages", "settings"]);
    expect(tx.objectStore("messages").keyPath).toBe("id");
    expect(tx.objectStore("settings").keyPath).toBe("name");
    await tx.done;
    db.close();
  });

  it("stores area-tagged messages and settings records", async () => {
    const db = await openPulseDb();
    await db.put("messages", {
      id: "m1",
      from: "a",
      to: "b",
      body: "hi",
      priority: "routine",
      createdAt: 1,
      status: "queued",
      history: [{ status: "queued", at: 1 }],
      area: "outbox",
    });
    await db.put("settings", { name: "device", value: "a" });
    await db.put("settings", { name: "online", value: false });
    expect((await db.get("messages", "m1"))?.area).toBe("outbox");
    expect((await db.get("settings", "device"))?.value).toBe("a");
    expect((await db.get("settings", "online"))?.value).toBe(false);
    db.close();
  });
});
