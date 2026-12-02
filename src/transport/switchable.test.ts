import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb, type PulseDatabase } from "../storage/db";
import { BroadcastTransport } from "./broadcast";
import { RelayTransport } from "./relay";
import { SwitchableTransport, selectTransport } from "./switchable";
import type { Envelope, Transport } from "./types";

class StubTransport implements Transport {
  handler: ((e: Envelope) => void) | null = null;
  online = false;
  sent: Envelope[] = [];
  send(e: Envelope) {
    this.sent.push(e);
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

const hello: Envelope = { kind: "HELLO", device: "alice" };

let db: PulseDatabase | undefined;

afterEach(async () => {
  db?.close();
  db = undefined;
  await deleteDB(DB_NAME);
});

describe("SwitchableTransport", () => {
  it("keeps the handler and the online flag when it switches", () => {
    const a = new StubTransport();
    const b = new StubTransport();
    const sw = new SwitchableTransport(a);
    const handler = vi.fn();
    sw.onReceive(handler);
    sw.setOnline(true);

    sw.use(b);

    expect(b.handler).toBe(handler);
    expect(b.online).toBe(true);
    expect(a.online).toBe(false);
    expect(sw.isOnline()).toBe(true);
    expect(sw.send(hello)).toEqual({ ok: true });
    expect(b.sent).toEqual([hello]);
    expect(a.sent).toEqual([]);
  });

  it("keeps an offline flag when it switches", () => {
    const a = new StubTransport();
    const b = new StubTransport();
    const sw = new SwitchableTransport(a);
    sw.setOnline(true);
    sw.setOnline(false);
    sw.use(b);
    expect(b.online).toBe(false);
    expect(sw.isOnline()).toBe(false);
  });

  it("passes received envelopes from the new transport to the old handler", () => {
    const a = new StubTransport();
    const b = new StubTransport();
    const sw = new SwitchableTransport(a);
    const handler = vi.fn();
    sw.onReceive(handler);
    sw.use(b);
    b.handler?.(hello);
    expect(handler).toHaveBeenCalledWith(hello);
  });
});

describe("selectTransport", () => {
  it("uses the shared Broadcast transport for an empty room", async () => {
    db = await openPulseDb();
    const deps = { db, getDevice: () => "alice" };
    const t = selectTransport("", deps);
    expect(t).toBeInstanceOf(BroadcastTransport);
    expect(selectTransport("", deps)).toBe(t);
  });

  it("uses a new Relay transport for a valid room", async () => {
    db = await openPulseDb();
    const deps = { db, getDevice: () => "alice" };
    const t = selectTransport("clinic-7", deps);
    expect(t).toBeInstanceOf(RelayTransport);
    expect(selectTransport("clinic-7", deps)).not.toBe(t);
  });

  it("keys the cursor by the current device name, read on every call", async () => {
    db = await openPulseDb();
    let device = "";
    const body = {
      envelopes: [{ seq: 7, envelope: hello }],
      cursor: 7,
    };
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify(body), { status: 200 }),
    );
    const t = selectTransport("clinic-7", {
      db,
      getDevice: () => device,
      relayOptions: {
        fetch: fetchFn as unknown as typeof fetch,
        setInterval: (() => 0) as unknown as typeof setInterval,
        clearInterval: (() => undefined) as unknown as typeof clearInterval,
      },
    }) as RelayTransport;
    const received: Envelope[] = [];
    t.onReceive((e) => received.push(e));

    // First run is not done: no device name, so nothing is polled or saved.
    t.setOnline(true);
    await t.pollOnce();
    expect(received).toEqual([]);
    expect(await db.getAll("settings")).toEqual([]);

    // The name is set later. The same transport now saves under that name.
    device = "alice";
    await t.pollOnce();
    await vi.waitFor(async () => {
      expect((await db!.get("settings", "relayCursor:clinic-7:alice"))?.value).toBe(7);
    });
    expect(await db.get("settings", "relayCursor:clinic-7:")).toBeUndefined();
    expect(received).toEqual([hello]);
  });
});
