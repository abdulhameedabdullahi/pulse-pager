// The only file in src/ui allowed to read the clock or make random ids.

let nowImpl: () => number = () => Date.now();
let newIdImpl: () => string = defaultNewId;
let newRoomCodeImpl: () => string = defaultNewRoomCode;

const ROOM_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ROOM_LENGTH = 8;

function defaultNewRoomCode(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: <T extends Uint8Array>(a: T) => T } }).crypto;
  let out = "";
  if (c && typeof c.getRandomValues === "function") {
    // Drop bytes of 252 or more (252 = 7 * 36) so every character is equally likely.
    while (out.length < ROOM_LENGTH) {
      const bytes = c.getRandomValues(new Uint8Array(16));
      for (const b of bytes) {
        if (b < 252 && out.length < ROOM_LENGTH) out += ROOM_ALPHABET[b % 36];
      }
    }
    return out;
  }
  while (out.length < ROOM_LENGTH) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * 36)];
  }
  return out;
}

function defaultNewId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  const part = () => Math.random().toString(16).slice(2, 10).padEnd(8, "0");
  return `${part()}-${part()}-${part()}`;
}

/** Current time in epoch milliseconds. */
export function now(): number {
  return nowImpl();
}

/** A new message id. */
export function newId(): string {
  return newIdImpl();
}

/** A new room code: 8 characters from a-z and 0-9. */
export function newRoomCode(): string {
  return newRoomCodeImpl();
}

/** Formats a timestamp for display, for example "14:05". */
export function formatTime(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

/** Replaces now() and/or newId(). Returns a function that restores the previous ones. */
export function overrideClock(o: {
  now?: () => number;
  newId?: () => string;
  roomCode?: () => string;
}): () => void {
  const prevNow = nowImpl;
  const prevNewId = newIdImpl;
  const prevRoomCode = newRoomCodeImpl;
  if (o.now) nowImpl = o.now;
  if (o.newId) newIdImpl = o.newId;
  if (o.roomCode) newRoomCodeImpl = o.roomCode;
  return () => {
    nowImpl = prevNow;
    newIdImpl = prevNewId;
    newRoomCodeImpl = prevRoomCode;
  };
}
