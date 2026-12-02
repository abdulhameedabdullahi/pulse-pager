// @vitest-environment node
// Feature: relay-transport, Property R2: Ordering
// **Validates: Requirements 3.1, 3.2, 3.3, 5.3**
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbSendSequence } from "../test-utils/relayArbitraries";
import { createFakeRedis } from "../test-utils/fakeRedis";
import { createMemoryBackend } from "./memoryStore";
import { createUpstashBackend } from "./upstashStore";
import type { Envelope } from "../sync/types";
import { MAILBOX_TTL_MS, MAX_PER_MAILBOX, type Backend } from "./store";

interface BackendFactory {
  readonly name: string;
  readonly make: () => Backend | Promise<Backend>;
}

// Add more backends here. Every property below runs over each one.
// The Upstash adapter has no clock, so the fake Redis clock is set to the `now` of each store call.
function makeUpstash(): Backend {
  const redis = createFakeRedis();
  const real = createUpstashBackend({ url: "https://fake.upstash.test", token: "t", fetch: redis.fetch });
  return {
    limiter: real.limiter,
    store: {
      append: (room, device, envelope, now) => (redis.setNow(now), real.store.append(room, device, envelope, now)),
      readSince: (room, device, since, now) => (redis.setNow(now), real.store.readSince(room, device, since, now)),
      listDevices: (room, now) => (redis.setNow(now), real.store.listDevices(room, now)),
      touch: (room, device, now) => (redis.setNow(now), real.store.touch(room, device, now)),
    },
  };
}

const backends: BackendFactory[] = [
  { name: "memory", make: () => createMemoryBackend() },
  { name: "upstash", make: makeUpstash },
];

const ROOM = "room-abc123";

describe.each(backends)("store properties ($name)", ({ make }) => {
  // Feature: relay-transport, Property R2
  it("R2: Seq is strictly increasing per mailbox and readSince(0) returns writes in order", async () => {
    await fc.assert(
      fc.asyncProperty(arbSendSequence, async (calls) => {
        const { store } = await make();
        const written = new Map<string, number[]>();
        const lastNow = calls.length > 0 ? calls[calls.length - 1]!.now : 0;

        for (const call of calls) {
          const seq = await store.append(ROOM, call.to, call.envelope, call.now);
          const seqs = written.get(call.to) ?? [];
          const prev = seqs[seqs.length - 1];
          if (prev !== undefined) expect(seq).toBeGreaterThan(prev);
          seqs.push(seq);
          written.set(call.to, seqs);
        }

        for (const [device, seqs] of written) {
          const read = await store.readSince(ROOM, device, 0, lastNow);
          expect(read.map((e) => e.seq)).toEqual(seqs);
          const expected = calls.filter((c) => c.to === device).map((c) => c.envelope);
          expect(read.map((e) => e.envelope)).toEqual(expected);
        }
      }),
    );
  });

  // Feature: relay-transport, Property R3
  // **Validates: Requirements 5.2, 5.4, 5.7, 5.8**
  it("R3: polls return only Seq above the cursor, exactly the new writes, and change nothing", async () => {
    await fc.assert(
      fc.asyncProperty(
        arbSendSequence,
        fc.nat(),
        fc.integer({ min: 0, max: 40 }),
        async (calls, splitRaw, since) => {
          const { store } = await make();
          const split = calls.length === 0 ? 0 : splitRaw % (calls.length + 1);
          const first = calls.slice(0, split);
          const second = calls.slice(split);
          const now = calls.length > 0 ? calls[calls.length - 1]!.now : 0;
          const devices = [...new Set(calls.map((c) => c.to))];

          const firstSeqs = new Map<string, number[]>();
          for (const c of first) {
            const seq = await store.append(ROOM, c.to, c.envelope, c.now);
            firstSeqs.set(c.to, [...(firstSeqs.get(c.to) ?? []), seq]);
          }

          const cursors = new Map<string, number>();
          for (const device of devices) {
            const a = await store.readSince(ROOM, device, since, now);
            const b = await store.readSince(ROOM, device, since, now);
            expect(b).toEqual(a);
            for (const e of a) expect(e.seq).toBeGreaterThan(since);
            cursors.set(device, a.length > 0 ? a[a.length - 1]!.seq : since);
          }

          const secondSeqs = new Map<string, number[]>();
          for (const c of second) {
            const seq = await store.append(ROOM, c.to, c.envelope, c.now);
            secondSeqs.set(c.to, [...(secondSeqs.get(c.to) ?? []), seq]);
          }

          for (const device of devices) {
            const cursor = cursors.get(device)!;
            const next = await store.readSince(ROOM, device, cursor, now);
            for (const e of next) expect(e.seq).toBeGreaterThan(cursor);
            const fresh = (secondSeqs.get(device) ?? []).map((s, i) => [s, i] as const).filter(([s]) => s > cursor);
            expect(next.map((e) => e.seq)).toEqual(fresh.map(([s]) => s));
            expect(next.map((e) => e.envelope)).toEqual(
              second.filter((c) => c.to === device).filter((_, i) => fresh.some(([, j]) => j === i)).map((c) => c.envelope),
            );
          }
        },
      ),
    );
  });

  // Feature: relay-transport, Property R4
  // **Validates: Requirements 3.4, 4.1, 4.2, 4.3**
  it("R4: a mailbox keeps at most 200 newest envelopes, and expiry leaves only the new one with a higher Seq", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 450 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        async (count, start, extra) => {
          const { store } = await make();
          const hello = (i: number): Envelope => ({ kind: "HELLO", device: `d${i}` });
          const seqs: number[] = [];
          for (let i = 0; i < count; i++) {
            seqs.push(await store.append(ROOM, "dev", hello(i), start + i));
          }
          const now = start + count;

          const held = await store.readSince(ROOM, "dev", 0, now);
          expect(held.length).toBe(Math.min(count, MAX_PER_MAILBOX));
          expect(held.map((e) => e.seq)).toEqual(seqs.slice(-MAX_PER_MAILBOX));
          expect(held.map((e) => e.envelope)).toEqual(
            Array.from({ length: count }, (_, i) => hello(i)).slice(-MAX_PER_MAILBOX),
          );

          const later = now + MAILBOX_TTL_MS + extra;
          const fresh = hello(count);
          const seq = await store.append(ROOM, "dev", fresh, later);
          for (const s of seqs) expect(seq).toBeGreaterThan(s);
          const after = await store.readSince(ROOM, "dev", 0, later);
          expect(after).toEqual([{ seq, envelope: fresh }]);
        },
      ),
    );
  });
});