import type { Message } from "../domain";
import { isOverdue, nextReAlertAt } from "../domain/escalation";

/**
 * Returns the overdue messages that are due a re-alert at `now`.
 * `shown` holds how many re-alerts each message has had. It lives in memory
 * only. For each returned message the count is raised by at least 1 and past
 * every slot already in the past, so a long gap gives one alert, not several.
 */
export function evaluateReAlerts(
  inbox: readonly Message[],
  now: number,
  timeoutMs: number,
  shown: Map<string, number>,
): Message[] {
  const due: Message[] = [];
  for (const message of inbox) {
    if (!isOverdue(message, now, timeoutMs)) continue;
    let n = shown.get(message.id) ?? 0;
    const next = nextReAlertAt(message, n, timeoutMs);
    if (next === null || now < next) continue;
    due.push(message);
    n = Math.max(0, Math.floor(n)) + 1;
    for (;;) {
      const slot = nextReAlertAt(message, n, timeoutMs);
      if (slot === null || slot > now) break;
      n += 1;
    }
    shown.set(message.id, n);
  }
  return due;
}
