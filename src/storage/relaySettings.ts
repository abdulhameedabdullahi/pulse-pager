import type { PulseDatabase } from "./db";

/** Same shape as CursorStore in src/transport/relay.ts. */
export interface RelayCursorStore {
  load(): Promise<number>;
  save(cursor: number): Promise<void>;
}

/** Returns the saved room code, or "" when none is saved or it is unreadable. */
export async function loadRoom(db: PulseDatabase): Promise<string> {
  try {
    const record = await db.get("settings", "room");
    if (record && record.name === "room" && typeof record.value === "string") {
      return record.value;
    }
  } catch {
    // Use the default: no room.
  }
  return "";
}

/** Saves the room code. Rejects if the write fails. */
export async function saveRoom(db: PulseDatabase, room: string): Promise<void> {
  await db.put("settings", { name: "room", value: room });
}

/**
 * Keeps the highest handled Seq for one room and device. A missing or
 * non-number record loads as 0. A failed read or write rejects.
 */
export function createCursorStore(
  db: PulseDatabase,
  room: string,
  device: string,
): RelayCursorStore {
  const name = `relayCursor:${room}:${device}` as const;
  return {
    async load() {
      const record = await db.get("settings", name);
      const value: unknown = record?.value;
      return typeof value === "number" && Number.isFinite(value) ? value : 0;
    },
    async save(cursor) {
      await db.put("settings", { name, value: cursor });
    },
  };
}
