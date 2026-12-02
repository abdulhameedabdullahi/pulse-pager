import type { Envelope } from "../sync/types";
import {
  MAILBOX_TTL_MS,
  MAX_PER_MAILBOX,
  type Backend,
  type StoredEnvelope,
} from "./store";

const MINUTE_MS = 60_000;

interface Mailbox {
  entries: StoredEnvelope[];
  lastWrite: number;
}

/**
 * In-memory Store and RateLimiter for tests and local development.
 * Never reads the clock: every method gets `now` as an argument.
 */
export function createMemoryBackend(): Backend {
  const mailboxes = new Map<string, Mailbox>();
  // Seq counters are kept apart from mailboxes and are never reset.
  const counters = new Map<string, number>();
  const devices = new Map<string, Map<string, number>>();
  const windows = new Map<string, { minute: number; count: number }>();

  // JSON keeps room/device pairs from colliding whatever characters they hold.
  const boxKey = (room: string, device: string): string => JSON.stringify([room, device]);
  const expired = (writtenAt: number, now: number): boolean => now - writtenAt >= MAILBOX_TTL_MS;

  return {
    store: {
      async append(room: string, device: string, envelope: Envelope, now: number): Promise<number> {
        const key = boxKey(room, device);
        const seq = (counters.get(key) ?? 0) + 1;
        counters.set(key, seq);
        let box = mailboxes.get(key);
        if (!box || expired(box.lastWrite, now)) {
          box = { entries: [], lastWrite: now };
          mailboxes.set(key, box);
        }
        box.entries.push({ seq, envelope });
        if (box.entries.length > MAX_PER_MAILBOX) {
          box.entries.splice(0, box.entries.length - MAX_PER_MAILBOX);
        }
        box.lastWrite = now;
        return seq;
      },

      async readSince(
        room: string,
        device: string,
        since: number,
        now: number,
      ): Promise<StoredEnvelope[]> {
        const box = mailboxes.get(boxKey(room, device));
        if (!box || expired(box.lastWrite, now)) return [];
        return box.entries.filter((e) => e.seq > since).map((e) => ({ ...e }));
      },

      async listDevices(room: string, now: number): Promise<string[]> {
        const seen = devices.get(room);
        if (!seen) return [];
        const result: string[] = [];
        for (const [name, at] of seen) {
          if (!expired(at, now)) result.push(name);
        }
        return result;
      },

      async touch(room: string, device: string, now: number): Promise<void> {
        let seen = devices.get(room);
        if (!seen) {
          seen = new Map();
          devices.set(room, seen);
        }
        seen.set(device, now);
      },
    },

    limiter: {
      async hit(
        room: string,
        now: number,
        limit: number,
      ): Promise<{ allowed: boolean; retryAfterSec: number }> {
        const minute = Math.floor(now / MINUTE_MS);
        const current = windows.get(room);
        // One counter per room and minute; an older minute is dropped.
        const count = (current && current.minute === minute ? current.count : 0) + 1;
        windows.set(room, { minute, count });
        const retryAfterSec = Math.max(1, Math.ceil(((minute + 1) * MINUTE_MS - now) / 1000));
        return { allowed: count <= limit, retryAfterSec };
      },
    },
  };
}
