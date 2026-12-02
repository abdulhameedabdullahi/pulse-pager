import type { Envelope } from "../sync/types";

/** Most envelopes one mailbox keeps. The oldest are dropped first. */
export const MAX_PER_MAILBOX = 200;
/** A mailbox (and a device) not written to for this long reads as empty. */
export const MAILBOX_TTL_MS = 24 * 60 * 60 * 1000;
/** The Seq counter outlives the mailbox by this long after the last write. */
export const SEQ_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Valid sends allowed per room per minute unless a handler sets another limit. */
export const DEFAULT_SENDS_PER_MINUTE = 60;

export interface StoredEnvelope {
  readonly seq: number;
  readonly envelope: Envelope;
}

export interface Store {
  /** Appends to a mailbox and returns the new Seq (starts at 1, never reused). */
  append(room: string, device: string, envelope: Envelope, now: number): Promise<number>;
  /** Returns envelopes with Seq greater than `since`, in Seq order. Changes nothing. */
  readSince(room: string, device: string, since: number, now: number): Promise<StoredEnvelope[]>;
  /** Devices seen in the last 24 hours. */
  listDevices(room: string, now: number): Promise<string[]>;
  /** Records that a device was seen at `now`. */
  touch(room: string, device: string, now: number): Promise<void>;
}

export interface RateLimiter {
  hit(
    room: string,
    now: number,
    limit: number,
  ): Promise<{ allowed: boolean; retryAfterSec: number }>;
}

export interface Backend {
  readonly store: Store;
  readonly limiter: RateLimiter;
}
