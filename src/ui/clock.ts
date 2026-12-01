// The only file in src/ui allowed to read the clock or make random ids.

let nowImpl: () => number = () => Date.now();
let newIdImpl: () => string = defaultNewId;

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
}): () => void {
  const prevNow = nowImpl;
  const prevNewId = newIdImpl;
  if (o.now) nowImpl = o.now;
  if (o.newId) newIdImpl = o.newId;
  return () => {
    nowImpl = prevNow;
    newIdImpl = prevNewId;
  };
}
