# Design: message-rules

## Overview

The domain layer is a set of pure TypeScript functions in `src/domain`. Each function takes plain data and returns `Result<T>`. No function reads a clock, generates ids, uses randomness, or touches the DOM, storage or timers. Callers pass `id` and `now` in. Inputs are never mutated; every change returns a new object or array.

Out of scope: UI, storage, transport, scheduling of retries, and id generation.

## File layout

```
src/domain/
  types.ts           Priority, Status, Message, HistoryEntry, ErrorCode, Result, ok/err helpers, rank tables
  createMessage.ts   createMessage
  advanceStatus.ts   advanceStatus
  receive.ts         receive
  ordering.ts        orderInbox, drainOrder
  retry.ts           nextRetryAt, RETRY_SCHEDULE_MS
  index.ts           public exports
  *.test.ts          property-based tests P1–P8
src/test-utils/
  arbitraries.ts     fast-check arbitraries shared by the tests
  referenceModel.ts  reference model for P7
```

## Types

```ts
type Priority = "routine" | "urgent" | "emergency";
type Status = "queued" | "sent" | "delivered" | "read" | "acknowledged";

interface HistoryEntry { readonly status: Status; readonly at: number }

interface Message {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly body: string;
  readonly priority: Priority;
  readonly createdAt: number;           // epoch milliseconds, supplied by the caller
  readonly status: Status;
  readonly history: readonly HistoryEntry[];
}

type ErrorCode =
  | "EMPTY_BODY" | "BODY_TOO_LONG" | "BAD_PRIORITY"
  | "BAD_TRANSITION" | "NOT_FOUND" | "DUPLICATE";

type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ErrorCode; readonly value?: T };

interface CreateMessageInput {
  readonly from: string;
  readonly to: string;
  readonly body: string;
  readonly priority: string;            // validated, so not narrowed to Priority
}
```

`Result` failures may carry a `value`. Only `DUPLICATE` uses this, to return the unchanged inbox as a non-fatal result (Requirement 4.2). `NOT_FOUND` is part of `ErrorCode` as specified, but none of the functions in this spec return it.

Lookup tables in `types.ts`:

- `PRIORITY_RANK = { emergency: 0, urgent: 1, routine: 2 }`
- `STATUS_ORDER = ["queued", "sent", "delivered", "read", "acknowledged"]`

## Functions

### createMessage(input, id, now): Result<Message>  (Req 1)

1. `body = input.body.trim()`.
2. If `body.length === 0`, return `err("EMPTY_BODY")`.
3. If `body.length > 140`, return `err("BODY_TOO_LONG")`.
4. If `input.priority` is not a key of `PRIORITY_RANK`, return `err("BAD_PRIORITY")`.
5. Return `ok({ id, from, to, body, priority, createdAt: now, status: "queued", history: [{ status: "queued", at: now }] })`.

Checks run in this order, so a message with both an empty body and a bad priority returns `EMPTY_BODY`. Length is JavaScript `string.length` (UTF-16 code units).

### advanceStatus(message, next, now): Result<Message>  (Req 2, 3)

Let `cur = indexOf(message.status)` and `nxt = indexOf(next)` in `STATUS_ORDER`.

| Case | Result |
|---|---|
| `nxt === cur + 1` | `ok`, status `next`, history + `{ next, now }` |
| `message.status === "delivered"` and `next === "acknowledged"` | `ok`, status `"acknowledged"`, history + `{ "read", now }` + `{ "acknowledged", now }` |
| anything else (backward, same, other skips, unknown `next`) | `err("BAD_TRANSITION")` |

On error the input message is returned untouched; because the function never mutates, "unchanged" holds by construction. Acknowledging from `queued` or `sent` falls into the last row (Req 3).

### receive(inbox, message, now): Result<readonly Message[]>  (Req 4)

1. If any `m.id === message.id` in `inbox`, return `{ ok: false, error: "DUPLICATE", value: inbox }` with the same array reference.
2. Otherwise return `ok([...inbox, { ...message, status: "delivered", history: [...message.history, { status: "delivered", at: now }] }])`.

`receive` does not check the incoming message's status; the requirement only fixes the result status as `"delivered"`.

### orderInbox(messages): Result<readonly Message[]>  (Req 5)

Returns a sorted copy using the comparator:

1. `PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]`
2. `b.createdAt - a.createdAt` (newest first)
3. `a.id < b.id ? -1 : a.id > b.id ? 1 : 0` (ascending id)

### drainOrder(outbox): Result<readonly Message[]>  (Req 6)

Same as `orderInbox` with step 2 reversed: `a.createdAt - b.createdAt` (oldest first).

Both functions copy the input before sorting (`[...xs].sort(cmp)`), so output is a permutation of input and the input is not mutated.

### nextRetryAt(attempt, now): Result<number>  (Req 7)

```ts
const RETRY_SCHEDULE_MS = [1000, 2000, 4000, 8000, 16000, 32000, 60000] as const;
```

`index = min(max(floor(attempt), 0), RETRY_SCHEDULE_MS.length - 1)`; return `ok(now + RETRY_SCHEDULE_MS[index])`. Attempt 0 maps to 1 second. Attempts beyond the end of the schedule stay at 60 seconds. Negative or fractional attempts are clamped and floored rather than rejected, because no error code exists for them. A `NaN` attempt is treated as 0.

## Error handling

No function throws. Every outcome is a `Result`. Helpers `ok(value)` and `err(code, value?)` in `types.ts` build results.

## Testing strategy

Tests use fast-check with `{ numRuns: 100 }` or more per property, in `src/domain/*.test.ts`. Arbitraries live in `src/test-utils/arbitraries.ts`:

- `arbPriority`, `arbStatus`
- `arbBody`: mixes empty, whitespace-only, short, exactly 140, and over-140 strings, with random leading and trailing whitespace
- `arbMessage`: a valid `Message` with a consistent history
- `arbMessages`: arrays of messages with unique ids and deliberately repeated `createdAt` values to exercise tie-breaks

| Property | Test file | Checks | Req |
|---|---|---|---|
| P1 Body rule | `createMessage.test.ts` | Trimmed empty → `EMPTY_BODY`; trimmed > 140 → `BODY_TOO_LONG`; otherwise ok and `body === input.trim()` | 1 |
| P2 Forward-only | `advanceStatus.test.ts` | For random sequences of `next` values, the status index never decreases; failed calls return the identical message | 2, 3 |
| P3 Idempotent receive | `receive.test.ts` | Receiving the same message N ≥ 1 times yields an inbox deep-equal to receiving it once | 4 |
| P4 Inbox order | `ordering.test.ts` | Adjacent pairs satisfy rank ascending, then `createdAt` descending, then id ascending; output is a permutation of input (same multiset of ids, same length) | 5 |
| P5 Drain order | `ordering.test.ts` | Same as P4 with `createdAt` ascending | 6 |
| P6 Retry delay | `retry.test.ts` | For `a ≤ b`, `delay(a) ≤ delay(b)`; `0 < delay ≤ 60000` | 7 |
| P7 Model-based | `model.test.ts` | See below | 2, 3, 4 |
| P8 Purity scan | `purity.test.ts` | See below | 8 |

### P7 model-based test

Uses fast-check commands (`fc.commands` with `fc.modelRun`). The reference model in `src/test-utils/referenceModel.ts` is a `Map<id, Status>` with hand-written rules:

- **create**: new id → `"queued"` (valid input only).
- **send**: `"queued"` → `"sent"`, else unchanged.
- **receive**: `"sent"` and not yet received → `"delivered"`, else unchanged.
- **read**: `"delivered"` → `"read"`, else unchanged.
- **acknowledge**: `"delivered"` or `"read"` → `"acknowledged"`, else unchanged.

The real side holds an outbox of messages and an inbox, and applies `createMessage`, `advanceStatus(…, "sent")`, `receive`, `advanceStatus(…, "read")` and `advanceStatus(…, "acknowledged")`. After every command the test asserts that each id's status matches the model. Ids and `now` come from counters inside the test, not from a clock.

### P8 purity scan

`purity.test.ts` lists the non-test `.ts` files in `src/domain` with Node `fs`, reads each one, and fails if any line matches one of these patterns: `Date.now`, `new Date(`, `Math.random`, `window`, `document`, `indexedDB`, `setTimeout`, `localStorage`. Files ending in `.test.ts` are excluded, because test files (including this one) legitimately contain the pattern strings and use `fs`.
