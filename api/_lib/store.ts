import type { Envelope } from "./types.js";

export const MAX_PER_MAILBOX = 200;
export const MAILBOX_TTL_MS = 24 * 60 * 60 * 1000;
export const SEQ_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_SENDS_PER_MINUTE = 60;

export interface StoredEnvelope {
  readonly seq: number;
  readonly envelope: Envelope;
}

export interface Store {
  append(room: string, device: string, envelope: Envelope, now: number): Promise<number>;
  readSince(room: string, device: string, since: number, now: number): Promise<StoredEnvelope[]>;
  listDevices(room: string, now: number): Promise<string[]>;
  touch(room: string, device: string, now: number): Promise<void>;
}

export interface RateLimiter {
  hit(room: string, now: number, limit: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
}

export interface Backend {
  readonly store: Store;
  readonly limiter: RateLimiter;
}
