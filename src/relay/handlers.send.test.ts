// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Envelope } from "../sync/types";
import { handleSend } from "./handlers";
import { createMemoryBackend } from "./memoryStore";
import type { Backend } from "./store";
import { MAX_ENVELOPE_BYTES } from "./validate";

const ROOM = "room-one";
const OTHER_ROOM = "room-two";
const T0 = 10 * 60_000;
const NOW = () => T0;

const hello: Envelope = { kind: "HELLO", device: "ann" };

function post(body: unknown, raw = false): Request {
  return new Request("http://relay.test/api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ? (body as string) : JSON.stringify(body),
  });
}

const valid = (over: Record<string, unknown> = {}) => ({
  room: ROOM,
  from: "ann",
  to: "bea",
  envelope: hello,
  ...over,
});

/** Wraps a backend and counts every write the handler makes. */
function spyBackend(): { backend: Backend; writes: () => number } {
  const inner = createMemoryBackend();
  let count = 0;
  const backend: Backend = {
    limiter: inner.limiter,
    store: {
      ...inner.store,
      async append(...args) {
        count++;
        return inner.store.append(...args);
      },
      async touch(...args) {
        count++;
        return inner.store.touch(...args);
      },
    },
  };
  return { backend, writes: () => count };
}

async function box(backend: Backend, room: string, device: string) {
  return backend.store.readSince(room, device, 0, T0);
}

describe("handleSend 200", () => {
  it("stores the envelope for a named device", async () => {
    const backend = createMemoryBackend();
    const res = await handleSend(post(valid()), { backend, now: NOW });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const stored = await box(backend, ROOM, "bea");
    expect(stored).toHaveLength(1);
    expect(stored[0]?.envelope).toEqual(hello);
  });

  it("stores one copy for each other known device when sent to *", async () => {
    const backend = createMemoryBackend();
    await backend.store.touch(ROOM, "bea", T0);
    await backend.store.touch(ROOM, "cy", T0);
    const res = await handleSend(post(valid({ to: "*" })), { backend, now: NOW });
    expect(res.status).toBe(200);
    expect(await box(backend, ROOM, "bea")).toHaveLength(1);
    expect(await box(backend, ROOM, "cy")).toHaveLength(1);
    expect(await box(backend, ROOM, "ann")).toHaveLength(0);
  });

  it("stores nothing when sent to * and no other device is known", async () => {
    const backend = createMemoryBackend();
    const res = await handleSend(post(valid({ to: "*" })), { backend, now: NOW });
    expect(res.status).toBe(200);
    expect(await box(backend, ROOM, "ann")).toHaveLength(0);
    expect(await backend.store.listDevices(ROOM, T0)).toEqual(["ann"]);
  });
});

describe("handleSend 400", () => {
  const oversized: Envelope = {
    kind: "HELLO",
    device: "x".repeat(MAX_ENVELOPE_BYTES + 1 - JSON.stringify({ kind: "HELLO", device: "" }).length),
  };

  const cases: Array<[string, Request, string]> = [
    ["bad room", post(valid({ room: "Bad Room!" })), "BAD_ROOM"],
    ["bad from", post(valid({ from: "*" })), "BAD_DEVICE"],
    ["bad to", post(valid({ to: "" })), "BAD_DEVICE"],
    ["bad JSON", post("{not json", true), "BAD_JSON"],
    ["bad envelope", post(valid({ envelope: { kind: "NOPE" } })), "BAD_ENVELOPE"],
    ["4097-byte envelope", post(valid({ envelope: oversized })), "ENVELOPE_TOO_LARGE"],
  ];

  it("builds an envelope of exactly 4097 bytes", () => {
    expect(new TextEncoder().encode(JSON.stringify(oversized)).length).toBe(4097);
  });

  for (const [name, request, code] of cases) {
    it(`rejects ${name} and leaves the store unchanged`, async () => {
      const { backend, writes } = spyBackend();
      const res = await handleSend(request, { backend, now: NOW });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: code });
      expect(writes()).toBe(0);
      expect(await backend.store.listDevices(ROOM, T0)).toEqual([]);
    });
  }
});

describe("handleSend 429", () => {
  it("rejects the 61st valid send in a minute with Retry-After", async () => {
    const backend = createMemoryBackend();
    for (let i = 0; i < 60; i++) {
      const ok = await handleSend(post(valid()), { backend, now: NOW });
      expect(ok.status).toBe(200);
    }
    const res = await handleSend(post(valid()), { backend, now: NOW });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "RATE_LIMITED" });
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(await box(backend, ROOM, "bea")).toHaveLength(60);
  });

  it("does not limit a different room", async () => {
    const backend = createMemoryBackend();
    for (let i = 0; i < 61; i++) await handleSend(post(valid()), { backend, now: NOW });
    const res = await handleSend(post(valid({ room: OTHER_ROOM })), { backend, now: NOW });
    expect(res.status).toBe(200);
  });

  it("does not count invalid sends against the quota", async () => {
    const backend = createMemoryBackend();
    for (let i = 0; i < 100; i++) {
      const bad = await handleSend(post(valid({ to: "" })), { backend, now: NOW });
      expect(bad.status).toBe(400);
    }
    for (let i = 0; i < 60; i++) {
      const ok = await handleSend(post(valid()), { backend, now: NOW });
      expect(ok.status).toBe(200);
    }
  });

  it("uses a custom limit", async () => {
    const backend = createMemoryBackend();
    const deps = { backend, now: NOW, limit: 2 };
    expect((await handleSend(post(valid()), deps)).status).toBe(200);
    expect((await handleSend(post(valid()), deps)).status).toBe(200);
    const res = await handleSend(post(valid()), deps);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).not.toBeNull();
  });
});

describe("handleSend 503", () => {
  it("answers 503 with no cause when the store throws", async () => {
    const inner = createMemoryBackend();
    const secret = "connection to db.internal:5432 refused";
    const backend: Backend = {
      limiter: inner.limiter,
      store: {
        ...inner.store,
        async append() {
          throw new Error(secret);
        },
      },
    };
    const res = await handleSend(post(valid()), { backend, now: NOW });
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "STORE_FAILED" });
    expect(text).not.toContain(secret);
    expect(text).not.toContain("Error");
  });
});
