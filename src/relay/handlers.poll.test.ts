// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Envelope } from "../sync/types";
import { handlePoll, handleSend } from "./handlers";
import { createMemoryBackend } from "./memoryStore";
import type { Backend } from "./store";

const ROOM = "room-one";
const T0 = 10 * 60_000;
const NOW = () => T0;

const hello: Envelope = { kind: "HELLO", device: "ann" };
const hello2: Envelope = { kind: "HELLO", device: "cy" };

function get(query: string): Request {
  return new Request(`http://relay.test/api/poll?${query}`, { method: "GET" });
}

const q = (over: Record<string, string | undefined> = {}) => {
  const p: Record<string, string | undefined> = { room: ROOM, device: "bea", since: "0", ...over };
  return Object.entries(p)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`)
    .join("&");
};

describe("handlePoll 200", () => {
  it("returns an empty list and cursor equal to since for an empty mailbox", async () => {
    const backend = createMemoryBackend();
    const res = await handlePoll(get(q({ since: "7" })), { backend, now: NOW });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ envelopes: [], cursor: 7 });
  });

  it("returns envelopes after since, in order, with the last Seq as cursor", async () => {
    const backend = createMemoryBackend();
    const s1 = await backend.store.append(ROOM, "bea", hello, T0);
    const s2 = await backend.store.append(ROOM, "bea", hello2, T0);
    const res = await handlePoll(get(q({ since: String(s1) })), { backend, now: NOW });
    expect(await res.json()).toEqual({
      envelopes: [{ seq: s2, envelope: hello2 }],
      cursor: s2,
    });
    const all = await handlePoll(get(q({ since: "0" })), { backend, now: NOW });
    expect(await all.json()).toEqual({
      envelopes: [
        { seq: s1, envelope: hello },
        { seq: s2, envelope: hello2 },
      ],
      cursor: s2,
    });
  });

  it("treats a missing since as 0", async () => {
    const backend = createMemoryBackend();
    const s1 = await backend.store.append(ROOM, "bea", hello, T0);
    const res = await handlePoll(get(q({ since: undefined })), { backend, now: NOW });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ envelopes: [{ seq: s1, envelope: hello }], cursor: s1 });
  });

  it("returns the same body for two identical polls", async () => {
    const backend = createMemoryBackend();
    await backend.store.append(ROOM, "bea", hello, T0);
    const a = await handlePoll(get(q()), { backend, now: NOW });
    const b = await handlePoll(get(q()), { backend, now: NOW });
    expect(await a.text()).toBe(await b.text());
  });

  it("does not remove envelopes", async () => {
    const backend = createMemoryBackend();
    await backend.store.append(ROOM, "bea", hello, T0);
    await handlePoll(get(q()), { backend, now: NOW });
    expect(await backend.store.readSince(ROOM, "bea", 0, T0)).toHaveLength(1);
  });

  it("makes the device known so a later * send reaches it", async () => {
    const backend = createMemoryBackend();
    const poll = await handlePoll(get(q()), { backend, now: NOW });
    expect(poll.status).toBe(200);
    const send = new Request("http://relay.test/api/send", {
      method: "POST",
      body: JSON.stringify({ room: ROOM, from: "ann", to: "*", envelope: hello }),
    });
    expect((await handleSend(send, { backend, now: NOW })).status).toBe(200);
    expect(await backend.store.readSince(ROOM, "bea", 0, T0)).toHaveLength(1);
  });
});

describe("handlePoll 400", () => {
  const cases: Array<[string, string, string]> = [
    ["bad room", q({ room: "Bad Room!" }), "BAD_ROOM"],
    ["bad device", q({ device: "*" }), "BAD_DEVICE"],
    ["since of -1", q({ since: "-1" }), "BAD_SINCE"],
    ["since of 1.5", q({ since: "1.5" }), "BAD_SINCE"],
    ["since of abc", q({ since: "abc" }), "BAD_SINCE"],
  ];
  for (const [name, query, code] of cases) {
    it(`rejects ${name} and leaves the store unchanged`, async () => {
      const backend = createMemoryBackend();
      const res = await handlePoll(get(query), { backend, now: NOW });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: code });
      expect(await backend.store.listDevices(ROOM, T0)).toEqual([]);
    });
  }
});

describe("handlePoll 503", () => {
  it("answers 503 with no cause when the store throws", async () => {
    const inner = createMemoryBackend();
    const secret = "connection to db.internal:5432 refused";
    const backend: Backend = {
      limiter: inner.limiter,
      store: {
        ...inner.store,
        async readSince() {
          throw new Error(secret);
        },
      },
    };
    const res = await handlePoll(get(q()), { backend, now: NOW });
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "STORE_FAILED" });
    expect(text).not.toContain(secret);
  });
});
