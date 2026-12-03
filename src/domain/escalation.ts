import type { Message } from "./types";

/** Time an emergency may wait for an answer before it is overdue. */
export const ESCALATION_MS = 120_000;
/** Shorter timeout used by the demo switch. */
export const DEMO_ESCALATION_MS = 10_000;
/** Most re-alerts shown for one message. */
export const MAX_RE_ALERTS = 5;

/**
 * Latest time a "delivered" entry was recorded, or null when there is none.
 */
export function deliveredAt(message: Message): number | null {
  let latest: number | null = null;
  for (const entry of message.history) {
    if (entry.status === "delivered" && (latest === null || entry.at > latest)) {
      latest = entry.at;
    }
  }
  return latest;
}

/**
 * True when an emergency was delivered, has not been acknowledged, and the
 * timeout has run out. Any other message is never overdue.
 */
export function isOverdue(message: Message, now: number, timeoutMs: number): boolean {
  if (message.priority !== "emergency") return false;
  if (message.status !== "delivered" && message.status !== "read") return false;
  const d = deliveredAt(message);
  if (d === null) return false;
  return now - d >= timeoutMs;
}

/**
 * Time of the next re-alert for an emergency, or null when there is none.
 * `alertsShown` below 0 or NaN counts as 0; a fraction is rounded down.
 * The first slot (0 shown) is the moment the message becomes overdue.
 */
export function nextReAlertAt(
  message: Message,
  alertsShown: number,
  timeoutMs: number,
): number | null {
  if (alertsShown >= MAX_RE_ALERTS) return null;
  if (message.priority !== "emergency" || message.status === "acknowledged") return null;
  const d = deliveredAt(message);
  if (d === null) return null;
  const shown = alertsShown > 0 ? Math.floor(alertsShown) : 0;
  return d + timeoutMs * (shown + 1);
}

/**
 * Puts overdue messages first and all others after them. The order inside
 * each group is kept. Returns a new array; the input is not changed.
 */
export function pinOverdue(
  ordered: readonly Message[],
  now: number,
  timeoutMs: number,
): Message[] {
  const overdue: Message[] = [];
  const others: Message[] = [];
  for (const message of ordered) {
    if (isOverdue(message, now, timeoutMs)) overdue.push(message);
    else others.push(message);
  }
  return [...overdue, ...others];
}
