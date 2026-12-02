import type { PulseDatabase } from "../storage/db";
import { createCursorStore, type RelayCursorStore } from "../storage/relaySettings";
import { BroadcastTransport } from "./broadcast";
import { RelayTransport, type RelayTransportOptions } from "./relay";
import type { Envelope, Transport } from "./types";

/**
 * A transport that holds one inner transport and can swap it.
 * The store and runner keep the same object when the room changes.
 */
export class SwitchableTransport implements Transport {
  private inner: Transport;
  private handler: ((envelope: Envelope) => void) | null = null;
  private online = false;

  constructor(initial: Transport) {
    this.inner = initial;
  }

  send(
    envelope: Envelope,
  ): { readonly ok: boolean } | Promise<{ readonly ok: boolean }> {
    return this.inner.send(envelope);
  }

  onReceive(handler: (envelope: Envelope) => void): void {
    this.handler = handler;
    this.inner.onReceive(handler);
  }

  setOnline(online: boolean): void {
    this.online = online;
    this.inner.setOnline(online);
  }

  isOnline(): boolean {
    return this.online;
  }

  /** Switches to `next`. The old transport goes offline. */
  use(next: Transport): void {
    if (next === this.inner) return;
    this.inner.setOnline(false);
    this.inner = next;
    if (this.handler !== null) next.onReceive(this.handler);
    next.setOnline(this.online);
  }
}

export interface SelectTransportDeps {
  readonly db: PulseDatabase;
  readonly getDevice: () => string;
  /** Extra options for tests, such as a fake fetch or timers. */
  readonly relayOptions?: Partial<
    Omit<RelayTransportOptions, "room" | "getDevice" | "cursors">
  >;
}

let broadcastTransport: BroadcastTransport | null = null;

/** The one shared BroadcastTransport, created on first use. */
export function getBroadcastTransport(): BroadcastTransport {
  broadcastTransport ??= new BroadcastTransport();
  return broadcastTransport;
}

/**
 * A cursor store that reads the device name on every call, so the cursor is
 * always saved under the real name even if first run finishes later.
 */
function createLazyCursorStore(
  db: PulseDatabase,
  room: string,
  getDevice: () => string,
): RelayCursorStore {
  return {
    load: () => createCursorStore(db, room, getDevice()).load(),
    save: (cursor) => createCursorStore(db, room, getDevice()).save(cursor),
  };
}

/** An empty room gives the shared tab-to-tab transport. Otherwise a new relay. */
export function selectTransport(
  room: string,
  deps: SelectTransportDeps,
): Transport {
  if (room === "") return getBroadcastTransport();
  return new RelayTransport({
    ...deps.relayOptions,
    room,
    getDevice: deps.getDevice,
    cursors: createLazyCursorStore(deps.db, room, deps.getDevice),
  });
}
