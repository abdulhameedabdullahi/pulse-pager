import { createContext, useContext } from "react";
import { validateRoom } from "../relay/validate";
import type { PulseDatabase } from "../storage/db";
import { saveRoom as writeRoom } from "../storage/relaySettings";
import type { SwitchableTransport } from "../transport/switchable";
import type { Transport } from "../transport/types";

export type SaveRoomResult =
  | { ok: true; message: string }
  | { ok: false; message: string };

export interface RelayConfig {
  getRoom(): string;
  saveRoom(input: string): Promise<SaveRoomResult>;
}

export const RELAY_MESSAGES = {
  roomSet: (code: string) => `Saved. Pulse now sends through room ${code}.`,
  roomEmpty: "Saved. Pulse now uses the demo link between tabs.",
  invalid: "Room codes are 6 to 32 letters, numbers or dashes.",
  writeFailed: "We could not save the room code. Try again.",
} as const;

export interface RelayConfigDeps {
  db: PulseDatabase;
  switchable: Pick<SwitchableTransport, "use">;
  /** Gives the transport for a room. "" means the demo link. */
  select: (room: string) => Transport;
  /** The room saved before this config was built. */
  initialRoom?: string;
}

export function createRelayConfig(deps: RelayConfigDeps): RelayConfig {
  let room = deps.initialRoom ?? "";
  return {
    getRoom: () => room,
    async saveRoom(input) {
      const code = input.trim().toLowerCase();
      if (code !== "") {
        const checked = validateRoom(code);
        if (!checked.ok) return { ok: false, message: RELAY_MESSAGES.invalid };
      }
      try {
        await writeRoom(deps.db, code);
      } catch {
        return { ok: false, message: RELAY_MESSAGES.writeFailed };
      }
      room = code;
      deps.switchable.use(deps.select(code));
      return {
        ok: true,
        message: code === "" ? RELAY_MESSAGES.roomEmpty : RELAY_MESSAGES.roomSet(code),
      };
    },
  };
}

export const RelayContext = createContext<RelayConfig | null>(null);

/** The Relay_Config from the nearest provider, or null when none is given. */
export function useRelay(): RelayConfig | null {
  return useContext(RelayContext);
}
