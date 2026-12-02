import type { Envelope } from "../sync/types";
import {
  MAILBOX_TTL_MS,
  MAX_PER_MAILBOX,
  SEQ_TTL_MS,
  type Backend,
  type StoredEnvelope,
} from "./store";

export interface UpstashOptions {
  readonly url: string;
  readonly token: string;
  readonly fetch?: typeof fetch;
}

type Arg = string | number;

const MINUTE_MS = 60_000;
const SEQ_TTL_SEC = SEQ_TTL_MS / 1000;
const MAILBOX_TTL_SEC = MAILBOX_TTL_MS / 1000;
const RATE_TTL_SEC = 120;

/**
 * Atomic append. KEYS[1] = seq counter, KEYS[2] = mailbox.
 * ARGV[1] = envelope JSON, ARGV[2] = seq TTL, ARGV[3] = mailbox TTL, ARGV[4] = rank to trim to.
 */
const APPEND_SCRIPT = [
  "local seq = redis.call('INCR', KEYS[1])",
  "redis.call('EXPIRE', KEYS[1], ARGV[2])",
  "redis.call('ZADD', KEYS[2], seq, seq .. ':' .. ARGV[1])",
  "redis.call('ZREMRANGEBYRANK', KEYS[2], 0, ARGV[4])",
  "redis.call('EXPIRE', KEYS[2], ARGV[3])",
  "return seq",
].join("\n");

/** Atomic touch. KEYS[1] = device hash. ARGV[1] = device, ARGV[2] = time, ARGV[3] = TTL. */
const TOUCH_SCRIPT = [
  "redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])",
  "redis.call('EXPIRE', KEYS[1], ARGV[3])",
  "return 1",
].join("\n");

/** Atomic rate count. KEYS[1] = counter. ARGV[1] = TTL. */
const HIT_SCRIPT = [
  "local n = redis.call('INCR', KEYS[1])",
  "redis.call('EXPIRE', KEYS[1], ARGV[1])",
  "return n",
].join("\n");

/** Store and RateLimiter on the Upstash REST API. Uses `fetch` only. */
export function createUpstashBackend(options: UpstashOptions): Backend {
  const base = options.url.replace(/\/+$/, "");
  const doFetch: typeof fetch = options.fetch ?? ((...args) => globalThis.fetch(...args));

  // Room and device go in the JSON body only, never in the URL.
  async function command(args: readonly Arg[]): Promise<unknown> {
    const res = await doFetch(base, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (res.status < 200 || res.status > 299) {
      throw new Error("Upstash request failed");
    }
    const body = (await res.json()) as { result?: unknown; error?: unknown } | null;
    if (body === null || typeof body !== "object") throw new Error("Upstash bad response");
    if (body.error !== undefined && body.error !== null) throw new Error("Upstash error");
    return body.result;
  }

  const boxKey = (room: string, device: string): string => `pulse:${room}:mb:${device}`;
  const seqKey = (room: string, device: string): string => `pulse:${room}:seq:${device}`;
  const devKey = (room: string): string => `pulse:${room}:dev`;
  const rateKey = (room: string, minute: number): string => `pulse:${room}:rl:${minute}`;

  return {
    store: {
      async append(room: string, device: string, envelope: Envelope): Promise<number> {
        const result = await command([
          "EVAL",
          APPEND_SCRIPT,
          2,
          seqKey(room, device),
          boxKey(room, device),
          JSON.stringify(envelope),
          SEQ_TTL_SEC,
          MAILBOX_TTL_SEC,
          -(MAX_PER_MAILBOX + 1),
        ]);
        const seq = Number(result);
        if (!Number.isSafeInteger(seq) || seq < 1) throw new Error("Upstash bad seq");
        return seq;
      },

      async readSince(room: string, device: string, since: number): Promise<StoredEnvelope[]> {
        const result = await command([
          "ZRANGEBYSCORE",
          boxKey(room, device),
          `(${since}`,
          "+inf",
          "LIMIT",
          0,
          MAX_PER_MAILBOX,
        ]);
        if (!Array.isArray(result)) throw new Error("Upstash bad response");
        return result.map((member): StoredEnvelope => {
          if (typeof member !== "string") throw new Error("Upstash bad member");
          // The Seq is everything before the first ':'; the JSON may hold ':' itself.
          const cut = member.indexOf(":");
          const seq = Number(member.slice(0, cut));
          if (cut < 1 || !Number.isSafeInteger(seq)) throw new Error("Upstash bad member");
          return { seq, envelope: JSON.parse(member.slice(cut + 1)) as Envelope };
        });
      },

      async listDevices(room: string, now: number): Promise<string[]> {
        const result = await command(["HGETALL", devKey(room)]);
        if (result === null || result === undefined) return [];
        if (!Array.isArray(result)) throw new Error("Upstash bad response");
        const devices: string[] = [];
        for (let i = 0; i + 1 < result.length; i += 2) {
          const name = result[i];
          const seenAt = Number(result[i + 1]);
          if (typeof name === "string" && now - seenAt < MAILBOX_TTL_MS) devices.push(name);
        }
        return devices;
      },

      async touch(room: string, device: string, now: number): Promise<void> {
        await command([
          "EVAL",
          TOUCH_SCRIPT,
          1,
          devKey(room),
          device,
          now,
          MAILBOX_TTL_SEC,
        ]);
      },
    },

    limiter: {
      async hit(
        room: string,
        now: number,
        limit: number,
      ): Promise<{ allowed: boolean; retryAfterSec: number }> {
        const minute = Math.floor(now / MINUTE_MS);
        const key = rateKey(room, minute);
        const count = Number(await command(["EVAL", HIT_SCRIPT, 1, key, RATE_TTL_SEC]));
        if (!Number.isFinite(count)) throw new Error("Upstash bad count");
        const retryAfterSec = Math.max(1, Math.ceil(((minute + 1) * MINUTE_MS - now) / 1000));
        return { allowed: count <= limit, retryAfterSec };
      },
    },
  };
}
