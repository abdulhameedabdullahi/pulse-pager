import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb } from "../storage/db";
import { createCursorStore } from "../storage/relaySettings";
import type { Envelope } from "./types";
import { RelayTransport } from "./relay";

const noopInterval = (() => 0) as unknown as typeof setInterval;
const noopClear = (() => undefined) as unknown as typeof clearInterval;

/** A simple relay that honours `since`. Writes append entries with rising seq. */
function fakeRelay() {
  const log: { seq: number; envelope: Envelope }[] = [];
  const fetchFn = async (url: string): Promise<Response> => {
    const since = Number(new URL(url, "http://x").searchParams.get("since"));
    const envelopes = log.filter((e) => e.seq > since);
    const cursor = log.length === 0 ? 0 : log[log.length - 1]!.seq;
    return new Response(JSON.stringify({ envelopes, cursor }), { status: 200 });
  };
  const write = () => {
    const seq = log.length + 1;
    log.push({ seq, envelope: { kind: "HELLO", device: `d${seq}` } as Envelope });
  };
  return { fetchFn: fetchFn as unknown as typeof fetch, write };
}

const settle = () => new Promise((r) => setTimeout(r, 15));

describe("Feature: relay-transport, Property R6: cursor persistence", () => {
  it("a rebuilt transport never passes on an envelope the first one handled", async () => {
    // **Validates: Requirements 11.1, 11.2, 11.3, 11.4**
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom("write", "poll"), { maxLength: 12 }),
        fc.array(fc.constantFrom("write", "poll"), { maxLength: 6 }),
        async (history, after) => {
          await deleteDB(DB_NAME);
          const db = await openPulseDb();
          try {
            const relay = fakeRelay();
            const build = (received: string[]) => {
              const t = new RelayTransport({
                room: "r",
                getDevice: () => "alice",
                cursors: createCursorStore(db, "r", "alice"),
                fetch: relay.fetchFn,
                setInterval: noopInterval,
                clearInterval: noopClear,
              });
              t.onReceive((e) => {
                if (e.kind === "HELLO") received.push(e.device);
              });
              return t;
            };

            const handledFirst: string[] = [];
            const first = build(handledFirst);
            first.setOnline(true);
            await settle();
            for (const op of history) {
              if (op === "write") relay.write();
              else await first.pollOnce();
            }
            first.setOnline(false);

            // Reload: a new transport on the same database.
            const handledSecond: string[] = [];
            const second = build(handledSecond);
            second.setOnline(true);
            await settle();
            for (const op of after) {
              if (op === "write") relay.write();
              else await second.pollOnce();
            }
            second.setOnline(false);

            for (const id of handledSecond) {
              expect(handledFirst).not.toContain(id);
            }
            expect(new Set(handledSecond).size).toBe(handledSecond.length);
          } finally {
            db.close();
          }
        },
      ),
    );
  }, 120_000);
});
