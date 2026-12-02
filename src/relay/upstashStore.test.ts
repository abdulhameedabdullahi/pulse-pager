// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Envelope } from "../sync/types";
import { createUpstashBackend } from "./upstashStore";

const URL_ = "https://example-relay.upstash.io";
const TOKEN = "secret-token-123";
const ROOM = "room-one";
const T0 = 10 * 60_000;

interface Call {
  url: string;
  init: RequestInit;
  args: unknown[];
}

function fakeFetch(reply: (args: unknown[]) => unknown, status = 200) {
  const calls: Call[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    const args = JSON.parse(String(init?.body)) as unknown[];
    calls.push({ url: String(url), init: init ?? {}, args });
    return new Response(JSON.stringify(reply(args)), { status });
  }) as typeof fetch;
  return { fn, calls };
}

const hello: Envelope = { kind: "HELLO", device: "ann" };

function first(calls: Call[]): Call {
  const c = calls[0];
  if (!c) throw new Error("no call was made");
  return c;
}

describe("upstash adapter commands", () => {
  it("append sends one EVAL with the expected keys and arguments", async () => {
    const { fn, calls } = fakeFetch(() => ({ result: 3 }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    expect(await b.store.append(ROOM, "bea", hello, T0)).toBe(3);
    const a = first(calls).args;
    expect(a[0]).toBe("EVAL");
    expect(a[2]).toBe(2);
    expect(a[3]).toBe(`pulse:${ROOM}:seq:bea`);
    expect(a[4]).toBe(`pulse:${ROOM}:mb:bea`);
    expect(a[5]).toBe(JSON.stringify(hello));
    expect(a.slice(6)).toEqual([7 * 86400, 86400, -201]);
  });

  it("readSince uses an exclusive ZRANGEBYSCORE with a limit of 200", async () => {
    const { fn, calls } = fakeFetch(() => ({ result: [] }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    expect(await b.store.readSince(ROOM, "bea", 5, T0)).toEqual([]);
    expect(first(calls).args).toEqual([
      "ZRANGEBYSCORE",
      `pulse:${ROOM}:mb:bea`,
      "(5",
      "+inf",
      "LIMIT",
      0,
      200,
    ]);
  });

  it("touch is a single atomic EVAL that sets the time and the expiry", async () => {
    const { fn, calls } = fakeFetch(() => ({ result: 1 }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    await b.store.touch(ROOM, "bea", T0);
    expect(calls).toHaveLength(1);
    const a = first(calls).args;
    expect(a[0]).toBe("EVAL");
    expect(String(a[1])).toContain("HSET");
    expect(String(a[1])).toContain("EXPIRE");
    expect(a.slice(2)).toEqual([1, `pulse:${ROOM}:dev`, "bea", T0, 86400]);
  });

  it("hit is a single atomic EVAL on a per-minute key", async () => {
    const { fn, calls } = fakeFetch(() => ({ result: 61 }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    const r = await b.limiter.hit(ROOM, T0 + 15_000, 60);
    expect(r).toEqual({ allowed: false, retryAfterSec: 45 });
    expect(calls).toHaveLength(1);
    const a = first(calls).args;
    expect(a[0]).toBe("EVAL");
    expect(String(a[1])).toContain("INCR");
    expect(String(a[1])).toContain("EXPIRE");
    expect(a.slice(2)).toEqual([1, `pulse:${ROOM}:rl:10`, 120]);
  });

  it("listDevices filters devices not seen for 24 hours", async () => {
    const { fn } = fakeFetch(() => ({ result: ["old", String(T0 - 86_400_000), "new", String(T0)] }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    expect(await b.store.listDevices(ROOM, T0)).toEqual(["new"]);
  });
});

describe("upstash adapter secrecy", () => {
  it("puts the token only in the Authorization header, and room and device not in the URL", async () => {
    const { fn, calls } = fakeFetch(() => ({ result: 1 }));
    const b = createUpstashBackend({ url: `${URL_}/`, token: TOKEN, fetch: fn });
    await b.store.append(ROOM, "bea", hello, T0);
    await b.store.touch(ROOM, "bea", T0);
    await b.limiter.hit(ROOM, T0, 60);
    for (const c of calls) {
      expect(c.url).toBe(URL_);
      expect(c.url).not.toContain(ROOM);
      expect(c.url).not.toContain("bea");
      expect(c.url).not.toContain(TOKEN);
      expect((c.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
      expect(String(c.init.body)).not.toContain(TOKEN);
      expect(c.init.method).toBe("POST");
    }
  });
});

describe("upstash adapter failures", () => {
  it("throws on a non-2xx response", async () => {
    const { fn } = fakeFetch(() => ({ result: 1 }), 500);
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    await expect(b.store.touch(ROOM, "bea", T0)).rejects.toThrow();
  });

  it("throws on an error field, without leaking its text", async () => {
    const { fn } = fakeFetch(() => ({ error: `WRONGPASS ${TOKEN}` }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    const err = await b.limiter.hit(ROOM, T0, 60).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(TOKEN);
  });

  it("throws when fetch fails", async () => {
    const fn = (async () => {
      throw new TypeError("network");
    }) as typeof fetch;
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    await expect(b.store.listDevices(ROOM, T0)).rejects.toThrow();
  });
});

describe("upstash adapter parsing and keys", () => {
  it("parses members whose JSON holds ':' and '{'", async () => {
    const msg: Envelope = {
      kind: "MESSAGE",
      message: {
        id: "m1",
        from: "a:b",
        to: "c",
        body: "{x}: 12:30 {\"k\":1}",
        priority: "routine",
        createdAt: 1,
      },
    } as unknown as Envelope;
    const members = [`4:${JSON.stringify(msg)}`, `12:${JSON.stringify(hello)}`];
    const { fn } = fakeFetch(() => ({ result: members }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    expect(await b.store.readSince(ROOM, "bea", 0, T0)).toEqual([
      { seq: 4, envelope: msg },
      { seq: 12, envelope: hello },
    ]);
  });

  it("rejects a malformed member", async () => {
    const { fn } = fakeFetch(() => ({ result: ["nocolon"] }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    await expect(b.store.readSince(ROOM, "bea", 0, T0)).rejects.toThrow();
  });

  it("gives different keys to a device name with ':' and to other devices", async () => {
    const { fn, calls } = fakeFetch(() => ({ result: 1 }));
    const b = createUpstashBackend({ url: URL_, token: TOKEN, fetch: fn });
    for (const d of ["a", "a:b", "b", "mb:a", "dev", "seq:a"]) {
      await b.store.append(ROOM, d, hello, T0);
    }
    const keys = calls.flatMap((c) => [c.args[3], c.args[4]] as string[]);
    expect(new Set(keys).size).toBe(keys.length);
    // The device hash key and rate key never match a mailbox or Seq key.
    await b.store.touch(ROOM, "x", T0);
    await b.limiter.hit(ROOM, T0, 60);
    const all = calls.map((c) => c.args[3] as string);
    const extra = all.slice(-2);
    for (const k of extra) expect(keys).not.toContain(k);
  });
});

describe("getBackend", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function load() {
    vi.resetModules();
    return (await import("../../api/_store")).getBackend;
  }

  it("uses memory when neither or only one variable is set", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    for (const env of [
      { url: "", token: "" },
      { url: URL_, token: "" },
      { url: "", token: TOKEN },
    ]) {
      vi.stubEnv("UPSTASH_REDIS_REST_URL", env.url);
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", env.token);
      const b = (await load())();
      await b.store.touch(ROOM, "bea", T0);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uses Upstash when both are set, and caches the instance", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ result: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubEnv("UPSTASH_REDIS_REST_URL", URL_);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", TOKEN);
    const getBackend = await load();
    const first = getBackend();
    expect(getBackend()).toBe(first);
    await first.store.touch(ROOM, "bea", T0);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
