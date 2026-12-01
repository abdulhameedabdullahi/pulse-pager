import { PRIORITY_RANK, ok } from "./types";
import type { Message, Result } from "./types";

/**
 * Builds a comparator: priority rank first, then createdAt in the given
 * direction, then id ascending. Shared by orderInbox and drainOrder.
 */
function byPriorityThenTime(
  newestFirst: boolean,
): (a: Message, b: Message) => number {
  return (a, b) => {
    const rank = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rank !== 0) return rank;
    const time = newestFirst
      ? b.createdAt - a.createdAt
      : a.createdAt - b.createdAt;
    if (time !== 0) return time;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

/** Emergency first, then urgent, then routine; newest first inside each group. */
export function orderInbox(
  messages: readonly Message[],
): Result<readonly Message[]> {
  return ok([...messages].sort(byPriorityThenTime(true)));
}

/** Emergency first, then urgent, then routine; oldest first inside each group. */
export function drainOrder(
  outbox: readonly Message[],
): Result<readonly Message[]> {
  return ok([...outbox].sort(byPriorityThenTime(false)));
}
