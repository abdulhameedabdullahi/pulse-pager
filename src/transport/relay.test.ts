import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Message } from "../domain/types";
import type { Envelope } from "./types";
import { RelayTransport, type CursorStore } from "./relay";

const message: Message = {
  id: "m1",
  from: "alice",
  to: "bob",
  body: "Hello",
  priority: "urgent",
  createdAt: 1000,
  status: "queued",
  history: [{ status: "queued", at: 1000 }],
};

const MESSAGE: Envelope = { kind: "MESSAGE", message };
const STATUS: Envelope = {
  kind: "STATUS",
  id: "m1",
  status: "delivered",
  at: 2000,
};
const HELLO: Envelope = { kind: "HELLO", device: "alice" };

function jsonResponse(status: number, body: unknown): Response {
  // A plain object, not a real Response: reading a real body uses I/O, which
  // is not finished by flushing microtasks and made tests slow under load.
  return {
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(JSON.parse(JSON.stringify(body)) as unknown),
  } as unknown as Response;
}

function memoryCursors(initial = 0): CursorStore & { value: number } {
  const store = {
    value: initial,
    load: async () => store.value,
    save: async (n: number) => {
      store.value = n;
    },
  };
  return store;
}

function pollBody(entries: Array<{ seq: number; envelope: Envelope }>) {
  return {
    envelopes: entries,
    cursor: entries.length > 0 ? entries[entries.length - 1]!.seq : 0,
  };
}

function make(fetchFn: ReturnType<typeof vi.fn>, cursors = memoryCursors()) {
  const transport = new RelayTransport({
    room: "room-1",
    getDevice: () => "alice",
    cursors,
    fetch: fetchFn as unknown as typeof fetch,
  });
  const received: Envelope[] = [];
  transport.onReceive((e) => received.push(e));
  return { transport, received, cursors };
}

function calls(f: ReturnType<typeof vi.fn>): Array<[string, RequestInit?]> {
  return f.mock.calls as unknown as Array<[string, RequestInit?]>;
}

function callUrl(f: ReturnType<typeof vi.fn>, i: number): string {
  return calls(f)[i]![0];
}

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RelayTransport offline", () => {
  it("makes no fetch call for send or poll", async () => {
    const fetchFn = vi.fn();
    const { transport } = make(fetchFn);
    expect(await transport.send(MESSAGE)).toEqual({ ok: false });
    await transport.pollOnce();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("makes no call after going offline again", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, pollBody([])));
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    transport.setOnline(false);
    fetchFn.mockClear();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await transport.send(STATUS)).toEqual({ ok: false });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("RelayTransport polling schedule", () => {
  it("polls at once when going online, then every 3 seconds", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, pollBody([])));
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2999);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("sends room, device and cursor in the poll query", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, pollBody([])));
    const { transport } = make(fetchFn, memoryCursors(7));
    transport.setOnline(true);
    await flush();
    const url = new URL(callUrl(fetchFn, 0), "http://x");
    expect(url.pathname).toBe("/api/poll");
    expect(url.searchParams.get("room")).toBe("room-1");
    expect(url.searchParams.get("device")).toBe("alice");
    expect(url.searchParams.get("since")).toBe("7");
  });

  it("stops the timer when going offline", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, pollBody([])));
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    transport.setOnline(false);
    fetchFn.mockClear();
    await vi.advanceTimersByTimeAsync(9000);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("hands envelopes to the handler in Seq order and moves the cursor", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(200, {
        envelopes: [
          { seq: 5, envelope: STATUS },
          { seq: 3, envelope: HELLO },
        ],
        cursor: 5,
      }),
    );
    const { transport, received, cursors } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    expect(received).toEqual([HELLO, STATUS]);
    expect(cursors.value).toBe(5);
  });

  it("ignores a failed poll and tries again at the next time", async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(jsonResponse(500, {}))
      .mockResolvedValue(jsonResponse(200, pollBody([{ seq: 1, envelope: HELLO }])));
    const { transport, received } = make(fetchFn);
    transport.setOnline(true);
    await vi.advanceTimersByTimeAsync(6000);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(received).toEqual([HELLO]);
  });

  it("does not start a poll while one is in progress", async () => {
    let release: (r: Response) => void = () => { };
    const fetchFn = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    release(jsonResponse(200, pollBody([])));
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe("RelayTransport stale polls", () => {
  it("passes nothing to the handler when a poll finishes after going offline", async () => {
    let release: (r: Response) => void = () => { };
    const fetchFn = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const { transport, received, cursors } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    transport.setOnline(false);
    release(jsonResponse(200, pollBody([{ seq: 1, envelope: HELLO }])));
    await flush();
    expect(received).toEqual([]);
    expect(cursors.value).toBe(0);
  });

  it("polls at once after a quick off then on, and drops the old result", async () => {
    const resolvers: Array<(r: Response) => void> = [];
    const fetchFn = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { transport, received } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    transport.setOnline(false);
    transport.setOnline(true);
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    resolvers[0]!(jsonResponse(200, pollBody([{ seq: 1, envelope: HELLO }])));
    await flush();
    expect(received).toEqual([]);
    resolvers[1]!(jsonResponse(200, pollBody([{ seq: 2, envelope: STATUS }])));
    await flush();
    expect(received).toEqual([STATUS]);
  });
});

describe("RelayTransport handler failure", () => {
  it("keeps the cursor where it was when the handler throws", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(200, pollBody([{ seq: 4, envelope: HELLO }])),
    );
    const cursors = memoryCursors(2);
    const { transport } = make(fetchFn, cursors);
    transport.onReceive(() => {
      throw new Error("boom");
    });
    transport.setOnline(true);
    await flush();
    expect(cursors.value).toBe(2);
    await vi.advanceTimersByTimeAsync(3000);
    const url = new URL(callUrl(fetchFn, 1), "http://x");
    expect(url.searchParams.get("since")).toBe("2");
  });
});

describe("RelayTransport send", () => {
  it("posts room, from, to and envelope as JSON to /api/send", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { ok: true }));
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    fetchFn.mockClear();
    const result = await transport.send(MESSAGE);
    expect(result).toEqual({ ok: true });
    const [url, init] = calls(fetchFn)[0]!;
    expect(url).toBe("/api/send");
    expect(init!.method).toBe("POST");
    expect(new Headers(init!.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(init!.body))).toEqual({
      room: "room-1",
      from: "alice",
      to: "bob",
      envelope: MESSAGE,
    });
  });

  it("uses * as the recipient of STATUS and HELLO", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { ok: true }));
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    fetchFn.mockClear();
    await transport.send(STATUS);
    await transport.send(HELLO);
    const tos = calls(fetchFn).map(
      (c) => JSON.parse(String(c[1]!.body)).to,
    );
    expect(tos).toEqual(["*", "*"]);
  });

  it("reports ok for 2xx and not ok for 500 or a network error", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, pollBody([])));
    const { transport } = make(fetchFn);
    transport.setOnline(true);
    await flush();
    fetchFn.mockReset();

    fetchFn.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await transport.send(MESSAGE)).toEqual({ ok: true });
    fetchFn.mockResolvedValueOnce(jsonResponse(500, { error: "STORE_FAILED" }));
    expect(await transport.send(MESSAGE)).toEqual({ ok: false });
    fetchFn.mockResolvedValueOnce(jsonResponse(429, { error: "RATE_LIMITED" }));
    expect(await transport.send(MESSAGE)).toEqual({ ok: false });
    fetchFn.mockRejectedValueOnce(new Error("network"));
    expect(await transport.send(MESSAGE)).toEqual({ ok: false });
  });
});
