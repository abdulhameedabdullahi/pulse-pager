# Requirements: message-rules

## Introduction

The message-rules feature is the pure domain layer of Pulse, located in `src/domain`. It validates and creates messages, moves them through a forward-only status lifecycle, receives them into an inbox idempotently, orders the inbox and outbox, and computes retry times.

Every function is pure. It reads no clock, uses no randomness, and touches no DOM, storage or timers. Ids and timestamps are passed in by the caller. Every function returns `Result<T>` with an error code and never throws.

## Glossary

- **Priority**: `"routine" | "urgent" | "emergency"`.
- **Priority rank**: emergency = 0, urgent = 1, routine = 2. Lower rank comes first.
- **Status**: `"queued" | "sent" | "delivered" | "read" | "acknowledged"`.
- **Status order**: queued < sent < delivered < read < acknowledged.
- **Message**: `{ id, from, to, body, priority, createdAt, status, history: { status, at }[] }`.
- **ErrorCode**: `EMPTY_BODY | BODY_TOO_LONG | BAD_PRIORITY | BAD_TRANSITION`.
- **Inbox**: a list of received messages.
- **Outbox**: a list of messages waiting to be sent.

## Requirements

### Requirement 1: Create a message

**User story:** As a sender, I want a message to be validated when it is created, so that only well-formed messages enter the system.

#### Acceptance criteria

1. WHEN `createMessage(input, id, now)` is called THEN the system SHALL trim the body before validating it.
2. IF the trimmed body is empty THEN the system SHALL return the error `EMPTY_BODY`.
3. IF the trimmed body is longer than 140 characters THEN the system SHALL return the error `BODY_TOO_LONG`.
4. IF the priority is not `"routine"`, `"urgent"` or `"emergency"` THEN the system SHALL return the error `BAD_PRIORITY`.
5. WHEN the input is valid THEN the system SHALL return a message with the given `id`, the given `from`, `to` and `priority`, `createdAt` equal to `now`, the trimmed body, status `"queued"`, and a history containing exactly one entry.
6. IF more than one validation fails THEN the system SHALL return the first failing error in this order: `BAD_PRIORITY`, `EMPTY_BODY`, `BODY_TOO_LONG`.

### Requirement 2: Advance status

**User story:** As the system, I want status changes to move only forward, so that a message's lifecycle is always consistent.

#### Acceptance criteria

1. WHEN `advanceStatus(message, next, now)` is called with the status that directly follows the current status in the order queued, sent, delivered, read, acknowledged THEN the system SHALL return the message with status `next` and a new history entry for `next`.
2. WHEN the current status is `"delivered"` and `next` is `"acknowledged"` THEN the system SHALL mark the message read first, so that the history gains a `"read"` entry followed by an `"acknowledged"` entry, and the returned status is `"acknowledged"`.
3. IF `next` skips ahead in any other case THEN the system SHALL return the error `BAD_TRANSITION`.
4. IF `next` is earlier than the current status THEN the system SHALL return the error `BAD_TRANSITION` and leave the message unchanged.
5. IF `next` equals the current status THEN the system SHALL return the error `BAD_TRANSITION` and leave the message unchanged.

### Requirement 3: Acknowledge only after delivery

**User story:** As a sender, I want acknowledgement to require delivery, so that an acknowledgement always means the recipient received the message.

#### Acceptance criteria

1. IF `advanceStatus` is called with `next` equal to `"acknowledged"` on a message that is not yet delivered THEN the system SHALL return the error `BAD_TRANSITION`.

### Requirement 4: Receive a message

**User story:** As a recipient, I want receiving to be idempotent, so that redelivered messages never appear twice.

#### Acceptance criteria

1. WHEN `receive(inbox, message, now)` is called with a message whose id is not in the inbox THEN the system SHALL return ok: true with the value `{ inbox, duplicate: false }`, where `inbox` contains the added message with status `"delivered"` and its history gains a `"delivered"` entry at `now`.
2. IF a message with the same id is already in the inbox THEN the system SHALL return ok: true with the inbox unchanged and a duplicate flag set to true.
3. The system SHALL NOT return an error from `receive` for a repeated message.

### Requirement 5: Order the inbox

**User story:** As a recipient, I want the most critical and newest messages first, so that I see what matters most.

#### Acceptance criteria

1. WHEN `orderInbox(messages)` is called THEN the system SHALL return emergency messages first, then urgent, then routine.
2. WHEN messages share a priority THEN the system SHALL order them newest `createdAt` first.
3. WHEN messages share a priority and `createdAt` THEN the system SHALL break the tie by id.
4. The system SHALL return exactly the same messages as the input, with none added or removed.

### Requirement 6: Drain the outbox

**User story:** As a sender, I want critical messages sent first and older messages before newer ones, so that urgent traffic goes out first and nothing starves within a priority.

#### Acceptance criteria

1. WHEN `drainOrder(outbox)` is called THEN the system SHALL return emergency messages first, then urgent, then routine.
2. WHEN messages share a priority THEN the system SHALL order them oldest `createdAt` first.
3. WHEN messages share a priority and `createdAt` THEN the system SHALL break the tie by id.
4. The system SHALL NOT drop any message.

### Requirement 7: Retry schedule

**User story:** As the system, I want a bounded backoff, so that failed sends are retried without flooding and without waiting too long.

#### Acceptance criteria

1. WHEN `nextRetryAt(attempt, now)` is called THEN the system SHALL return `now` plus a delay taken from a fixed schedule: attempts 0 to 6 give 1, 2, 4, 8, 16, 32 and 60 seconds, and any attempt of 6 or higher gives 60 seconds. Negative attempts are treated as 0.
2. The delay SHALL never decrease as `attempt` grows.
3. The delay SHALL never exceed 60 seconds.

### Requirement 8: Purity

**User story:** As a developer, I want the domain to be pure, so that it is deterministic and easy to test.

#### Acceptance criteria

1. The domain code in `src/domain` SHALL NOT reference any of: `Date.now`, `new Date(`, `Math.random`, `window`, `document`, `indexedDB`, `localStorage`, `setTimeout`, `setInterval`.
2. The domain code in `src/domain` SHALL NOT import from `src/storage`, `src/transport` or `src/ui`.
3. WHEN the domain code is checked for the references in 8.1 THEN the scan SHALL first remove comments and string literals from each file, and SHALL then match the forbidden names as whole words, so that `documentId` passes, a comment mentioning `document` passes, and a real reference such as `document.body` or `Date.now()` fails.
