import type { Envelope, Transport } from "./types";

export const DEFAULT_POLL_MS = 3000;

/** Saves and loads the highest Seq this device has handled. */
export interface CursorStore {
  load(): Promise<number>;
  save(cursor: number): Promise<void>;
}

export interface RelayTransportOptions {
  readonly room: string;
  /** The current device name. Empty until first run is done. */
  readonly getDevice: () => string;
  readonly cursors: CursorStore;
  readonly fetch?: typeof fetch;
  readonly pollMs?: number;
  readonly setInterval?: typeof setInterval;
  readonly clearInterval?: typeof clearInterval;
}

interface PollEntry {
  readonly seq: number;
  readonly envelope: Envelope;
}

function isPollBody(
  value: unknown,
): value is { envelopes: PollEntry[]; cursor: number } {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { envelopes?: unknown; cursor?: unknown };
  return (
    Array.isArray(v.envelopes) &&
    typeof v.cursor === "number" &&
    Number.isFinite(v.cursor)
  );
}

export class RelayTransport implements Transport {
  private online = false;
  private handler: ((envelope: Envelope) => void) | null = null;
  private cursor: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The epoch of the poll in progress, or null. A stale poll does not block a new one. */
  private pollingEpoch: number | null = null;
  private epoch = 0;

  private readonly room: string;
  private readonly getDevice: () => string;
  private readonly cursors: CursorStore;
  private readonly fetchFn: typeof fetch;
  private readonly pollMs: number;
  private readonly setIntervalFn: typeof setInterval;
  private readonly clearIntervalFn: typeof clearInterval;

  constructor(options: RelayTransportOptions) {
    this.room = options.room;
    this.getDevice = options.getDevice;
    this.cursors = options.cursors;
    this.fetchFn =
      options.fetch ?? ((...args) => globalThis.fetch(...args));
    this.pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.setIntervalFn =
      options.setInterval ??
      (((cb: () => void, ms?: number) =>
        globalThis.setInterval(cb, ms)) as typeof setInterval);
    this.clearIntervalFn =
      options.clearInterval ??
      (((id: ReturnType<typeof setInterval>) =>
        globalThis.clearInterval(id)) as typeof clearInterval);
  }

  send(envelope: Envelope): Promise<{ readonly ok: boolean }> | { readonly ok: boolean } {
    const from = this.getDevice();
    if (!this.online || from === "") return { ok: false };
    const to = envelope.kind === "MESSAGE" ? envelope.message.to : "*";
    return this.post({ room: this.room, from, to, envelope });
  }

  private async post(body: unknown): Promise<{ readonly ok: boolean }> {
    try {
      const res = await this.fetchFn("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { ok: res.status >= 200 && res.status < 300 };
    } catch {
      return { ok: false };
    }
  }

  onReceive(handler: (envelope: Envelope) => void): void {
    this.handler = handler;
  }

  setOnline(online: boolean): void {
    this.epoch += 1;
    this.online = online;
    if (this.timer !== null) {
      this.clearIntervalFn(this.timer);
      this.timer = null;
    }
    if (online) {
      void this.pollOnce();
      this.timer = this.setIntervalFn(() => {
        void this.pollOnce();
      }, this.pollMs);
    }
  }

  isOnline(): boolean {
    return this.online;
  }

  /** Runs one poll. Exposed so tests can drive it. Never throws. */
  async pollOnce(): Promise<void> {
    if (!this.online || this.pollingEpoch === this.epoch) return;
    const device = this.getDevice();
    if (device === "") return;
    const epoch = this.epoch;
    this.pollingEpoch = epoch;
    try {
      if (this.cursor === null) {
        try {
          const loaded = await this.cursors.load();
          this.cursor =
            Number.isFinite(loaded) && loaded >= 0 ? loaded : 0;
        } catch {
          this.cursor = 0;
        }
        if (epoch !== this.epoch || !this.online) return;
      }
      const since = this.cursor;
      const query =
        `room=${encodeURIComponent(this.room)}` +
        `&device=${encodeURIComponent(device)}` +
        `&since=${encodeURIComponent(String(since))}`;
      const res = await this.fetchFn(`/api/poll?${query}`);
      if (res.status < 200 || res.status >= 300) return;
      const body: unknown = await res.json();
      if (epoch !== this.epoch || !this.online) return;
      if (!isPollBody(body)) return;

      // Never deliver an envelope at or below the cursor (Requirement 11.4).
      const entries = body.envelopes
        .filter((entry) => entry.seq > since)
        .sort((a, b) => a.seq - b.seq);
      for (const entry of entries) {
        if (this.handler !== null) this.handler(entry.envelope);
      }
      const next = Math.max(since, body.cursor);
      if (next === since) return;
      this.cursor = next;
      try {
        await this.cursors.save(next);
      } catch {
        // Keep working with the cursor in memory.
      }
    } catch {
      // A failed poll, or a handler that threw, is tried again next time.
    } finally {
      if (this.pollingEpoch === epoch) this.pollingEpoch = null;
    }
  }
}
