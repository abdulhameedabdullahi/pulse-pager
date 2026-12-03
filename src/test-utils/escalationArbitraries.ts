import fc from "fast-check";
import {
  STATUS_ORDER,
  type HistoryEntry,
  type Message,
  type Priority,
} from "../domain/types";
import { arbPriority } from "./arbitraries";

const MAX_TIME = 1_000_000_000_000;

/** Times are integers from 0 to 1e12, so arithmetic stays exact. */
export const arbTime: fc.Arbitrary<number> = fc.integer({ min: 0, max: MAX_TIME });

/** Timeouts are integers from 1 to 1e7. */
export const arbTimeout: fc.Arbitrary<number> = fc.integer({ min: 1, max: 10_000_000 });

const arbId = fc.string({ minLength: 1, maxLength: 12 });
const arbBodyText = fc.string({ minLength: 1, maxLength: 140 }).filter((s) => s.trim().length > 0);

/**
 * A history that starts with `queued`, follows STATUS_ORDER with no gaps,
 * and has non-decreasing times.
 */
export const arbHistory: fc.Arbitrary<HistoryEntry[]> = fc
  .integer({ min: 1, max: STATUS_ORDER.length })
  .chain((length) =>
    fc
      .array(arbTime, { minLength: length, maxLength: length })
      .map((times) => [...times].sort((a, b) => a - b))
      .map((times) =>
        STATUS_ORDER.slice(0, length).map((status, i) => ({ status, at: times[i] ?? 0 })),
      ),
  );

function build(
  priority: Priority,
  history: HistoryEntry[],
  ids: { id: string; from: string; to: string; body: string },
): Message {
  const last = history[history.length - 1] as HistoryEntry;
  return {
    ...ids,
    priority,
    createdAt: history[0]?.at ?? 0,
    status: last.status,
    history,
  };
}

const arbIds = fc.record({ id: arbId, from: arbId, to: arbId, body: arbBodyText });

/** A message of the given priority, with any status and a history that fits it. */
export function arbMessageWithPriority(priority: Priority): fc.Arbitrary<Message> {
  return fc.tuple(arbHistory, arbIds).map(([history, ids]) => build(priority, history, ids));
}

/** A message of any priority and status. */
export const arbAnyMessage: fc.Arbitrary<Message> = arbPriority.chain(arbMessageWithPriority);

/**
 * An emergency with a `delivered` entry at time `d`. Its status is
 * `delivered` or `read`. Entries before `delivered` are at or before `d`,
 * and a `read` entry is at or after `d`.
 */
export function arbEmergencyDelivered(d: number): fc.Arbitrary<Message> {
  return fc
    .record({
      ids: arbIds,
      queuedAt: fc.integer({ min: 0, max: d }),
      sentGap: fc.integer({ min: 0, max: d }),
      read: fc.boolean(),
      readAt: fc.integer({ min: d, max: Math.max(d, MAX_TIME) }),
    })
    .map(({ ids, queuedAt, sentGap, read, readAt }) => {
      const sentAt = Math.max(queuedAt, Math.min(d, sentGap));
      const history: HistoryEntry[] = [
        { status: "queued", at: queuedAt },
        { status: "sent", at: sentAt },
        { status: "delivered", at: d },
      ];
      if (read) history.push({ status: "read", at: readAt });
      return build("emergency", history, ids);
    });
}
