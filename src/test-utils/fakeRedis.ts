/**
 * A small fake of the Upstash REST API, for tests.
 * It implements only the commands src/relay/upstashStore.ts sends, including
 * the effects of its three Lua scripts (recognised by their content).
 * The adapter has no clock, so the test sets one with `setNow`. Keys expire
 * when the clock reaches their expiry time.
 */
export interface FakeRedis {
  readonly fetch: typeof fetch;
  /** Sets the time (ms) that EXPIRE and expiry checks use. */
  setNow(now: number): void;
}

type Cmd = readonly (string | number)[];

interface Entry {
  kind: "string" | "zset" | "hash";
  str: number;
  zset: { score: number; member: string }[];
  hash: Map<string, string>;
  expiresAt: number | null;
}

export function createFakeRedis(): FakeRedis {
  const data = new Map<string, Entry>();
  let now = 0;

  const live = (key: string): Entry | undefined => {
    const e = data.get(key);
    if (e && e.expiresAt !== null && now >= e.expiresAt) {
      data.delete(key);
      return undefined;
    }
    return e;
  };
  const make = (key: string, kind: Entry["kind"]): Entry => {
    let e = live(key);
    if (!e) {
      e = { kind, str: 0, zset: [], hash: new Map(), expiresAt: null };
      data.set(key, e);
    }
    return e;
  };
  const expire = (key: string, sec: number): void => {
    const e = live(key);
    if (e) e.expiresAt = now + Number(sec) * 1000;
  };
  const incr = (key: string): number => {
    const e = make(key, "string");
    e.str += 1;
    return e.str;
  };

  function run(cmd: Cmd): unknown {
    const name = String(cmd[0]).toUpperCase();
    if (name === "EVAL") {
      const script = String(cmd[1]);
      const numKeys = Number(cmd[2]);
      const keys = cmd.slice(3, 3 + numKeys).map(String);
      const argv = cmd.slice(3 + numKeys);
      if (script.includes("ZADD")) {
        // append: seq counter, mailbox, envelope JSON, seq TTL, mailbox TTL, trim rank
        const seq = incr(keys[0]!);
        expire(keys[0]!, Number(argv[1]));
        const box = make(keys[1]!, "zset");
        box.zset.push({ score: seq, member: `${seq}:${String(argv[0])}` });
        box.zset.sort((a, b) => a.score - b.score);
        const stop = Number(argv[3]);
        const end = stop < 0 ? box.zset.length + stop : stop;
        if (end >= 0) box.zset.splice(0, Math.min(end, box.zset.length - 1) + 1);
        expire(keys[1]!, Number(argv[2]));
        return seq;
      }
      if (script.includes("HSET")) {
        make(keys[0]!, "hash").hash.set(String(argv[0]), String(argv[1]));
        expire(keys[0]!, Number(argv[2]));
        return 1;
      }
      if (script.includes("INCR")) {
        const n = incr(keys[0]!);
        expire(keys[0]!, Number(argv[0]));
        return n;
      }
      throw new Error("fakeRedis: unknown script");
    }
    if (name === "ZRANGEBYSCORE") {
      const e = live(String(cmd[1]));
      if (!e) return [];
      const min = String(cmd[2]);
      const exclusive = min.startsWith("(");
      const low = Number(exclusive ? min.slice(1) : min);
      const limit = cmd[3] === "LIMIT" ? Number(cmd[5]) : Infinity;
      return e.zset
        .filter((z) => (exclusive ? z.score > low : z.score >= low))
        .slice(0, limit)
        .map((z) => z.member);
    }
    if (name === "HGETALL") {
      const e = live(String(cmd[1]));
      if (!e) return [];
      return [...e.hash].flat();
    }
    throw new Error(`fakeRedis: unsupported command ${name}`);
  }

  const fakeFetch = (async (_url: unknown, init?: { body?: unknown }): Promise<Response> => {
    try {
      const result = run(JSON.parse(String(init?.body)) as Cmd);
      return new Response(JSON.stringify({ result }), { status: 200 });
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err) }), { status: 200 });
    }
  }) as typeof fetch;

  return {
    fetch: fakeFetch,
    setNow(value: number) {
      now = value;
    },
  };
}
