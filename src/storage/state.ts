import type { Message, Priority, Status } from "../domain/types";
import { STATUS_ORDER } from "../domain/types";
import type { State } from "../sync/types";
import type { Area, MessageRecord, PulseDatabase } from "./db";
import { SaveQueue } from "./saveQueue";

/** Queue shared by every saveState call, so writes never overlap. */
export const sharedSaveQueue = new SaveQueue();

const AREAS: readonly Area[] = ["outbox", "sent", "inbox"];
const PRIORITIES: readonly Priority[] = ["routine", "urgent", "emergency"];

/** Enqueues a write for every message and both settings records. */
export function saveState(
  db: PulseDatabase,
  state: State,
  queue: SaveQueue = sharedSaveQueue,
): void {
  for (const area of AREAS) {
    state[area].forEach((message, seq) => {
      const record: MessageRecord = {
        ...message,
        area,
        seq,
        ...(state.attempts[message.id] !== undefined && {
          attempts: state.attempts[message.id],
        }),
        ...(state.nextAt[message.id] !== undefined && {
          nextAt: state.nextAt[message.id],
        }),
      };
      queue.enqueue(async () => {
        await db.put("messages", record);
      });
    });
  }
  queue.enqueue(async () => {
    await db.put("settings", { name: "device", value: state.device });
  });
  queue.enqueue(async () => {
    await db.put("settings", { name: "online", value: state.online });
  });
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/** Returns the message and its extras, or throws if the record is unusable. */
function decodeMessage(raw: unknown): {
  area: Area;
  seq: number;
  message: Message;
  attempts?: number;
  nextAt?: number;
} {
  if (!isObject(raw)) throw new Error("not an object");
  const { area, seq, attempts, nextAt, ...rest } = raw;
  const m = rest as Record<string, unknown>;
  if (!AREAS.includes(area as Area)) throw new Error("bad area");
  if (
    typeof m.id !== "string" ||
    typeof m.from !== "string" ||
    typeof m.to !== "string" ||
    typeof m.body !== "string" ||
    typeof m.createdAt !== "number" ||
    !PRIORITIES.includes(m.priority as Priority) ||
    !STATUS_ORDER.includes(m.status as Status) ||
    !Array.isArray(m.history)
  ) {
    throw new Error("bad message");
  }
  if (attempts !== undefined && typeof attempts !== "number") {
    throw new Error("bad attempts");
  }
  if (nextAt !== undefined && typeof nextAt !== "number") {
    throw new Error("bad nextAt");
  }
  return {
    area: area as Area,
    seq: typeof seq === "number" ? seq : Number.MAX_SAFE_INTEGER,
    message: rest as unknown as Message,
    ...(attempts !== undefined ? { attempts: attempts as number } : {}),
    ...(nextAt !== undefined ? { nextAt: nextAt as number } : {}),
  };
}

/**
 * Rebuilds the state from the database. Records that cannot be read or
 * decoded are skipped. Missing settings fall back to an empty device name
 * and offline.
 */
export async function loadState(db: PulseDatabase): Promise<State> {
  const lists: Record<Area, { seq: number; message: Message }[]> = {
    outbox: [],
    sent: [],
    inbox: [],
  };
  const attempts: Record<string, number> = {};
  const nextAt: Record<string, number> = {};
  let device = "";
  let online = false;

  try {
    let cursor = await db.transaction("messages").store.openCursor();
    while (cursor) {
      try {
        const d = decodeMessage(cursor.value);
        lists[d.area].push({ seq: d.seq, message: d.message });
        if (d.attempts !== undefined) attempts[d.message.id] = d.attempts;
        if (d.nextAt !== undefined) nextAt[d.message.id] = d.nextAt;
      } catch {
        // Skip a record that cannot be decoded.
      }
      try {
        cursor = await cursor.continue();
      } catch {
        break;
      }
    }
  } catch {
    // Messages that could not be read are left out.
  }

  try {
    for (const s of await db.getAll("settings")) {
      if (!isObject(s)) continue;
      if (s.name === "device" && typeof s.value === "string") device = s.value;
      if (s.name === "online" && typeof s.value === "boolean") online = s.value;
    }
  } catch {
    // Use the defaults.
  }

  const ordered = (area: Area): Message[] =>
    lists[area].sort((a, b) => a.seq - b.seq).map((e) => e.message);

  return {
    device,
    online,
    outbox: ordered("outbox"),
    sent: ordered("sent"),
    inbox: ordered("inbox"),
    attempts,
    nextAt,
  };
}
