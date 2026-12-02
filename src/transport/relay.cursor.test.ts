import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteDB } from "idb";
import { DB_NAME, openPulseDb, type PulseDatabase } from "../storage/db";
import { createCursorStore } from "../storage/relaySettings";
import type { Envelope } from "./types";
import { RelayTransport, type CursorStore } from "./relay";

const noopInterval = (() => 0) as unknown as typeof setInterval;
const noopClear = (() => undefined) as unknown as typeof clearInterval;

const entries = [1, 2, 3].map((seq) => ({
  seq,
  envelope: { kind: "HELLO", device: `d${seq}` } as Envelope,
}));

/** A relay that ignores `since` and always returns every envelope. */
function stubbornFetch() {
  return vi.fn(async (_url: string) =>
    new Response(JSON.stringify({ envelopes: entries, cursor: 3 }), {
      status: 200,
    }),
  );
}

function build(cursors: CursorStore, fetchFn: ReturnType<typeof stubbornFetch>) {
  const transport = new RelayTransport({
    room: "r",
    getDevice: () => "alice",
    cursors,
    fetch: fetchFn as unknown as typeof fetch,
    setInterval: noopInterval,
    clearInterval: noopClear,
  });
  const received: Envelope[] = [];
  transport.onReceive((e) => received.push(e));
  return { transport, received };
}

async function runPoll(transport: RelayTransport): Promise<void> {
  transport.setOnline(true);
  // setOnline starts a poll; wait for it to finish.
  await vi.waitFor(async () => {
    await transport.pollOnce();
  });
  await new Promise((r) => setTimeout(r, 20));
}

let db: PulseDatabase | undefined;

afterEach(async () => {
  db?.close();
  db = undefined;
  await deleteDB(DB_NAME);
});

describe("RelayTransport cursor persistence", () => {
  it("saves the cursor, and a rebuilt transport delivers nothing at or below it", async () => {
    db = await openPulseDb();
    const first = build(createCursorStore(db, "r", "alice"), stubbornFetch());
    await runPoll(first.transport);
    expect(first.received).toHaveLength(3);
    expect(await createCursorStore(db, "r", "alice").load()).toBe(3);
    first.transport.setOnline(false);

    const fetchFn = stubbornFetch();
    const second = build(createCursorStore(db, "r", "alice"), fetchFn);
    await runPoll(second.transport);
    expect(fetchFn).toHaveBeenCalled();
    expect(fetchFn.mock.calls[0]![0]).toContain("since=3");
    expect(second.received).toEqual([]);
  });

  it("starts at 0 and still delivers when cursors.load fails", async () => {
    const save = vi.fn(async () => {});
    const fetchFn = stubbornFetch();
    const { transport, received } = build(
      { load: async () => Promise.reject(new Error("no")), save },
      fetchFn,
    );
    await runPoll(transport);
    expect(fetchFn.mock.calls[0]![0]).toContain("since=0");
    expect(received).toHaveLength(3);
    expect(save).toHaveBeenCalledWith(3);
  });

  it("keeps working in memory when cursors.save fails", async () => {
    const fetchFn = stubbornFetch();
    const { transport, received } = build(
      { load: async () => 0, save: async () => Promise.reject(new Error("no")) },
      fetchFn,
    );
    await runPoll(transport);
    expect(received).toHaveLength(3);
    await transport.pollOnce();
    expect(fetchFn.mock.calls.at(-1)![0]).toContain("since=3");
    expect(received).toHaveLength(3);
  });
});
