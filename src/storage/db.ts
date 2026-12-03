import { openDB } from "idb";
import type { DBSchema, IDBPDatabase } from "idb";
import type { Message } from "../domain/types";

export const DB_NAME = "pulse";
export const DB_VERSION = 1;

export type Area = "outbox" | "sent" | "inbox";

/** A stored message, tagged with the list it belongs to. */
export interface MessageRecord extends Message {
  readonly area: Area;
  /** Position inside its list, so load restores the saved order. */
  readonly seq?: number;
  readonly attempts?: number;
  readonly nextAt?: number;
}

export type SettingRecord =
  | { readonly name: "device"; readonly value: string }
  | { readonly name: "online"; readonly value: boolean }
  | { readonly name: "room"; readonly value: string }
  | { readonly name: "fastEscalation"; readonly value: boolean }
  | { readonly name: `relayCursor:${string}`; readonly value: number };

export interface PulseDB extends DBSchema {
  messages: {
    key: string;
    value: MessageRecord;
  };
  settings: {
    key: string;
    value: SettingRecord;
  };
}

export type PulseDatabase = IDBPDatabase<PulseDB>;

export function openPulseDb(): Promise<PulseDatabase> {
  return openDB<PulseDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("messages")) {
        db.createObjectStore("messages", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "name" });
      }
    },
  });
}
