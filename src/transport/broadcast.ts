import type { Envelope, Transport } from "./types";

export const CHANNEL_NAME = "pulse-link";

/** The part of BroadcastChannel that the transport uses. */
export interface ChannelLike {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export class BroadcastTransport implements Transport {
  private online = false;
  private handler: ((envelope: Envelope) => void) | null = null;
  private readonly channel: ChannelLike;

  constructor(channel?: ChannelLike) {
    this.channel = channel ?? (new BroadcastChannel(CHANNEL_NAME) as ChannelLike);
    this.channel.onmessage = (event) => {
      if (!this.online || this.handler === null) return;
      this.handler(event.data as Envelope);
    };
  }

  send(envelope: Envelope): { readonly ok: boolean } {
    if (!this.online) return { ok: false };
    try {
      this.channel.postMessage(envelope);
      return { ok: true };
    } catch {
      return { ok: false };
    }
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
}
