import type { Envelope } from "../sync/types";

export type { Envelope };

export interface Transport {
  send(
    envelope: Envelope,
  ): { readonly ok: boolean } | Promise<{ readonly ok: boolean }>;
  onReceive(handler: (envelope: Envelope) => void): void;
  setOnline(online: boolean): void;
  isOnline(): boolean;
}
