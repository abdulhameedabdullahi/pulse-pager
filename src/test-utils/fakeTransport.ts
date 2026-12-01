import type { Envelope, Transport } from "../transport/types";

/** Returns a number in [0, 1), like Math.random. Supply a seeded one for deterministic tests. */
export type Rng = () => number;

export interface FakeLinkOptions {
  readonly rng: Rng;
  /** Probability (0..1) that an envelope sent while online is lost in transit. */
  readonly dropProbability?: number;
  /** Probability (0..1) that an envelope is delivered twice. */
  readonly duplicateProbability?: number;
  /** Probability (0..1) used for each swap when shuffling in-flight envelopes. */
  readonly reorderProbability?: number;
}

export interface FakeEndpoint extends Transport {
  /** Number of envelopes sent to this endpoint and not yet delivered. */
  pendingCount(): number;
  /**
   * Delivers every in-flight envelope addressed to this endpoint, possibly reordered.
   * Envelopes arriving while this endpoint is offline or has no handler are lost.
   * Envelopes sent by handlers during delivery wait for the next call.
   */
  deliver(): number;
}

export interface FakeLink {
  readonly a: FakeEndpoint;
  readonly b: FakeEndpoint;
}

class Endpoint implements FakeEndpoint {
  peer: Endpoint | undefined;
  private online = false;
  private handler: ((envelope: Envelope) => void) | undefined;
  private inFlight: Envelope[] = [];

  constructor(private readonly options: FakeLinkOptions) {}

  send(envelope: Envelope): { readonly ok: boolean } {
    if (!this.online) return { ok: false };
    const { rng, dropProbability = 0, duplicateProbability = 0 } = this.options;
    // The sender cannot tell that an envelope was lost, so a drop still returns ok.
    if (rng() < dropProbability) return { ok: true };
    this.peer?.inFlight.push(envelope);
    if (rng() < duplicateProbability) this.peer?.inFlight.push(envelope);
    return { ok: true };
  }

  onReceive(handler: (envelope: Envelope) => void): void {
    this.handler = handler;
  }

  setOnline(online: boolean): void {
    this.online = online;
  }

  isOnline(): boolean {
    return this.online;
  }

  pendingCount(): number {
    return this.inFlight.length;
  }

  deliver(): number {
    const batch = this.inFlight;
    this.inFlight = [];
    const { rng, reorderProbability = 0 } = this.options;
    for (let i = batch.length - 1; i > 0; i--) {
      if (rng() < reorderProbability) {
        const j = Math.min(i, Math.floor(rng() * (i + 1)));
        const x = batch[i] as Envelope;
        batch[i] = batch[j] as Envelope;
        batch[j] = x;
      }
    }
    if (!this.online || !this.handler) return 0;
    for (const envelope of batch) this.handler(envelope);
    return batch.length;
  }
}

/** Creates two connected in-memory transports. Both start offline. */
export function createFakeLink(options: FakeLinkOptions): FakeLink {
  const a = new Endpoint(options);
  const b = new Endpoint(options);
  a.peer = b;
  b.peer = a;
  return { a, b };
}

/** A small seeded rng (mulberry32) for deterministic tests. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
