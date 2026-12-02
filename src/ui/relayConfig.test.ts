import { afterEach, describe, expect, it } from "vitest";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb, type MessageRecord, type PulseDatabase } from "../storage/db";
import { loadRoom } from "../storage/relaySettings";
import { SwitchableTransport } from "../transport/switchable";
import type { Envelope, Transport } from "../transport/types";
import { RELAY_MESSAGES, createRelayConfig } from "./relayConfig";

class StubTransport implements Transport {
  handler: ((e: Envelope) => void) | null = null;
  online = false;
  send() {
    return { ok: this.online };
  }
  onReceive(h: (e: Envelope) => void) {
    this.handler = h;
  }
  setOnline(o: boolean) {
    this.online = o;
  }
  isOnline() {
    return this.online;
  }
}

let db: PulseDatabase | undefined;

afterEach(async () => {
  db?.close();
  db = undefined;
  await deleteDB(DB_NAME);
});

async function setup() {
  db = await openPulseDb();
  const demo = new StubTransport();
  const relay = new StubTransport();
  const switchable = new SwitchableTransport(demo);
  const selected: string[] = [];
  const config = createRelayConfig({
    db,
    switchable,
    select: (room) => {
      selected.push(room);
      return room === "" ? demo : relay;
    },
  });
  return { db, demo, relay, switchable, selected, config };
}

function record(id: string, area: MessageRecord["area"]): MessageRecord {
  return {
    id,
    area,
    from: "alice",
    to: "bob",
    body: `body ${id}`,
    priority: "urgent",
    createdAt: 1000,
    status: "queued",
    history: [{ status: "queued", at: 1000 }],
  };
}

describe("createRelayConfig.saveRoom", () => {
  it("an empty room uses the demo link", async () => {
    const s = await setup();
    await s.config.saveRoom("clinic-7");
    const result = await s.config.saveRoom("   ");
    expect(result).toEqual({ ok: true, message: RELAY_MESSAGES.roomEmpty });
    expect(s.selected).toEqual(["clinic-7", ""]);
    expect(await loadRoom(s.db)).toBe("");
    expect(s.config.getRoom()).toBe("");
  });

  it("a valid room is trimmed, lowercased, saved and switched to the relay", async () => {
    const s = await setup();
    const result = await s.config.saveRoom("  Clinic-7 ");
    expect(result).toEqual({ ok: true, message: RELAY_MESSAGES.roomSet("clinic-7") });
    expect(await loadRoom(s.db)).toBe("clinic-7");
    expect(s.selected).toEqual(["clinic-7"]);
    expect(s.config.getRoom()).toBe("clinic-7");
    s.switchable.setOnline(true);
    expect(s.relay.online).toBe(true);
  });

  it.each(["ab", "has space", "under_score", "x".repeat(33)])(
    "invalid input %j saves nothing and does not switch",
    async (input) => {
      const s = await setup();
      const result = await s.config.saveRoom(input);
      expect(result).toEqual({ ok: false, message: RELAY_MESSAGES.invalid });
      expect(await s.db.getAll("settings")).toEqual([]);
      expect(s.selected).toEqual([]);
      expect(s.config.getRoom()).toBe("");
    },
  );

  it("a failed write keeps the old transport and the old room", async () => {
    const s = await setup();
    await s.config.saveRoom("clinic-7");
    s.switchable.setOnline(true);

    const broken = {
      put: () => Promise.reject(new Error("disk full")),
    } as unknown as PulseDatabase;
    const demo = new StubTransport();
    const sw = new SwitchableTransport(demo);
    const selected: string[] = [];
    const config = createRelayConfig({
      db: broken,
      switchable: sw,
      select: (room) => {
        selected.push(room);
        return new StubTransport();
      },
      initialRoom: "old-room",
    });

    const result = await config.saveRoom("new-room");
    expect(result).toEqual({ ok: false, message: RELAY_MESSAGES.writeFailed });
    expect(selected).toEqual([]);
    expect(config.getRoom()).toBe("old-room");
    sw.setOnline(true);
    expect(demo.online).toBe(true);
  });

  it("keeps the handler and the online flag across a switch", async () => {
    const s = await setup();
    const handler = () => undefined;
    s.switchable.onReceive(handler);
    s.switchable.setOnline(true);
    await s.config.saveRoom("clinic-7");
    expect(s.relay.handler).toBe(handler);
    expect(s.relay.online).toBe(true);
    expect(s.demo.online).toBe(false);
  });

  it("leaves outbox, sent and inbox messages unchanged after a switch", async () => {
    const s = await setup();
    for (const [id, area] of [
      ["m1", "outbox"],
      ["m2", "sent"],
      ["m3", "inbox"],
    ] as const) {
      await s.db.put("messages", record(id, area));
    }
    const before = await s.db.getAll("messages");

    await s.config.saveRoom("clinic-7");
    await s.config.saveRoom("");

    expect(await s.db.getAll("messages")).toEqual(before);
    expect(before.map((m) => m.area).sort()).toEqual(["inbox", "outbox", "sent"]);
  });
});
