# Requirements Document

## Feature: offline-queue

## Introduction

The offline-queue feature adds the sync engine, transport and storage layers that sit around the pure message-rules domain. `src/sync` is a pure reducer that decides what to transmit and persist; it never reads a clock, generates ids, uses randomness, or touches the DOM, storage or timers. `src/transport` defines a `Transport` interface and a `BroadcastChannel` implementation that simulates a link between browser tabs. `src/storage` persists engine state to IndexedDB through a save queue. The engine reuses `createMessage`, `advanceStatus`, `receive`, `drainOrder` and `nextRetryAt` from `src/domain` rather than re-implementing them.

## Glossary

- **Sync_Engine**: the pure reducer in `src/sync/engine.ts`, exposed as `step(state, event)`.
- **Device**: a string identifying one simulated pager, equal to a message's `from` or `to`.
- **Outbox**: messages in `State.outbox`, with status `"queued"` or later up to and including `"sent"`, that this device created and is sending.
- **Sent**: messages in `State.sent`, with status `"sent"` or later, that this device created and is still tracking for delivery confirmation.
- **Inbox**: messages in `State.inbox`, received by this device.
- **Attempts**: `State.attempts`, a map from message id to the number of send attempts made.
- **NextAt**: `State.nextAt`, a map from message id to the epoch millisecond at or after which the message is next eligible to be transmitted.
- **Envelope**: `{ kind: "MESSAGE", message } | { kind: "STATUS", id, status, at } | { kind: "HELLO", device }`, defined in `src/transport/types.ts`.
- **Transport**: the interface `{ send(envelope): { ok }, onReceive(handler), setOnline(boolean), isOnline(): boolean }`.
- **Effect**: an instruction returned by the Sync_Engine, either `{ kind: "transmit", envelope }` or `{ kind: "persist" }`.
- **TICK**: the event that asks the Sync_Engine to check for due retries and send them.
- **Due**: a message's `NextAt` value is at or before the `now` given to the Sync_Engine.
- **Save_Queue**: the component in `src/storage` that runs writes to IndexedDB one at a time, in order.

## Requirements

### Requirement 1: Accept a send request

**User Story:** As a sender, I want a message I create to be queued immediately, so that it is never lost even if the device has no signal.

#### Acceptance criteria

1. WHEN the Sync_Engine receives a `SEND_REQUESTED` event with a message THEN the Sync_Engine SHALL add the message to the Outbox with status `"queued"` and set its NextAt to the message's `createdAt`.
2. WHEN the Sync_Engine receives a `SEND_REQUESTED` event THEN the Sync_Engine SHALL return a `persist` effect.
3. WHERE the device is offline, WHEN the Sync_Engine receives a `SEND_REQUESTED` event THEN the Sync_Engine SHALL accept the message into the Outbox the same as when online.

### Requirement 2: Offline silence

**User Story:** As a sender on an unreliable network, I want nothing to go out while I have no signal, so that Pulse never claims a message was sent when it was not.

#### Acceptance criteria

1. WHILE the device is offline, THE Sync_Engine SHALL NOT return a `transmit` effect for any event.

### Requirement 3: Drain order on tick

**User Story:** As a sender, I want due messages sent in a predictable order when the connection returns, so that the most critical and oldest traffic goes out first.

#### Acceptance criteria

1. WHILE the device is online, WHEN the Sync_Engine receives a `TICK` event THEN the Sync_Engine SHALL transmit every message in the Outbox and Sent whose status is `"queued"` or `"sent"` and whose NextAt is Due, in the order given by `drainOrder`.
2. WHEN a `TICK` event would make more than 20 messages Due THEN the Sync_Engine SHALL transmit at most 20 of them, in `drainOrder` order.

### Requirement 4: Send result updates retry state

**User Story:** As a sender, I want a confirmed send to stop blocking retries and a failed send to back off, so that the device does not flood the link.

#### Acceptance criteria

1. WHEN the Sync_Engine receives a `SEND_RESULT` event with `ok: true` for a message in the Outbox THEN the Sync_Engine SHALL move the message from the Outbox to Sent using `advanceStatus` to `"sent"` and SHALL set its NextAt using `nextRetryAt(attempt, now)`.
2. WHEN the Sync_Engine receives a `SEND_RESULT` event with `ok: false` THEN the Sync_Engine SHALL leave the message in its current list, increment its Attempts, and set its NextAt using `nextRetryAt(attempt, now)`.

### Requirement 5: No message is deleted

**User Story:** As a sender, I want certainty that a message is never silently dropped, so that I can trust the delivery status I see.

#### Acceptance criteria

1. THE Sync_Engine SHALL NOT remove a message from the Outbox or Sent except by moving it from the Outbox to Sent.
2. THE Sync_Engine SHALL NOT delete a message from the Outbox, Sent or Inbox in response to any event.

### Requirement 6: Receive a message envelope

**User Story:** As a recipient, I want an incoming message to be added to my inbox and confirmed, so that the sender knows it arrived.

#### Acceptance criteria

1. WHEN the Sync_Engine receives an `ENVELOPE_RECEIVED` event with a `MESSAGE` envelope addressed to this Device THEN the Sync_Engine SHALL add the message to the Inbox using `receive` and SHALL return a `transmit` effect with a `STATUS` envelope whose status is `"delivered"`.
2. IF the `MESSAGE` envelope's message id is already in the Inbox THEN the Sync_Engine SHALL leave the Inbox unchanged and SHALL still return a `transmit` effect with a `STATUS` envelope whose status is `"delivered"`.
3. IF a `MESSAGE` envelope is addressed to a Device other than this Device THEN the Sync_Engine SHALL ignore the envelope.

### Requirement 7: Receive a status envelope

**User Story:** As a sender, I want status updates from the recipient applied in order, so that my view of a message's progress never goes backward.

#### Acceptance criteria

1. WHEN the Sync_Engine receives an `ENVELOPE_RECEIVED` event with a `STATUS` envelope for a message in Sent, and the envelope's status is later than the message's current status THEN the Sync_Engine SHALL apply the status using `advanceStatus`.
2. IF the envelope's status is earlier than or equal to the message's current status THEN the Sync_Engine SHALL ignore the envelope without an error.
3. WHILE a message's status is `"delivered"` or later, THE Sync_Engine SHALL NOT transmit that message again.

### Requirement 8: Read and acknowledge locally

**User Story:** As a recipient, I want reading and acknowledging a message to update my own copy and notify the sender, so that the sender sees my response.

#### Acceptance criteria

1. WHEN the Sync_Engine receives a `USER_READ` event for a message in the Inbox THEN the Sync_Engine SHALL move the message to status `"read"`, SHALL return a `transmit` effect with a `STATUS` envelope whose status is `"read"`, and SHALL return a `persist` effect.
2. WHEN the Sync_Engine receives a `USER_ACK` event for a message in the Inbox THEN the Sync_Engine SHALL move the message to status `"acknowledged"`, marking it `"read"` first if it is not already read, SHALL return a `transmit` effect with a `STATUS` envelope whose status is `"acknowledged"`, and SHALL return a `persist` effect.

### Requirement 9: Hello triggers immediate retry

**User Story:** As a sender, I want queued messages to go out as soon as the recipient reappears, so that I do not wait for the next scheduled retry.

#### Acceptance criteria

1. WHEN the Sync_Engine receives an `ENVELOPE_RECEIVED` event with a `HELLO` envelope from another Device THEN the Sync_Engine SHALL set NextAt to `now` for every message in the Outbox and Sent that is addressed to that Device.

### Requirement 10: Online and offline transitions

**User Story:** As a user, I want to announce myself when I come back online, so that others know to retry sending to me.

#### Acceptance criteria

1. WHEN the Sync_Engine receives a `WENT_ONLINE` event THEN the Sync_Engine SHALL set online to true and SHALL return a `transmit` effect with a `HELLO` envelope.
2. WHEN the Sync_Engine receives a `WENT_OFFLINE` event THEN the Sync_Engine SHALL set online to false.

### Requirement 11: BroadcastChannel transport when offline

**User Story:** As a user who has switched on airplane mode, I want the simulated link to stop sending and receiving, so that the demo matches a device with no signal.

#### Acceptance criteria

1. THE BroadcastChannel transport SHALL use the channel name `"pulse-link"`.
2. WHILE the BroadcastChannel transport is offline, WHEN `send` is called THEN the BroadcastChannel transport SHALL return `{ ok: false }` and SHALL NOT post the envelope.
3. WHILE the BroadcastChannel transport is offline, THE BroadcastChannel transport SHALL ignore incoming envelopes.

### Requirement 12: BroadcastChannel transport when online

**User Story:** As a user with signal, I want envelopes to actually reach the other tab, so that the two simulated devices can exchange messages.

#### Acceptance criteria

1. WHILE the BroadcastChannel transport is online, WHEN `send` is called THEN the BroadcastChannel transport SHALL post the envelope on the channel and SHALL return `{ ok: true }`.

### Requirement 13: Runner wiring

**User Story:** As a developer, I want a small, single place that reads the clock and drives the engine, so that the pure engine and the transport stay testable in isolation.

#### Acceptance criteria

1. THE runner SHALL be the only component that reads the clock to drive `TICK` events into the Sync_Engine.
2. THE runner SHALL feed Transport events into the Sync_Engine as events and SHALL apply the Sync_Engine's `transmit` effects by calling the Transport.
3. THE runner implementation file SHALL be no more than 80 lines long.

### Requirement 14: Simulation disclosure

**User Story:** As a user, I want to know the demo link is not a real network, so that I do not mistake it for real connectivity.

#### Acceptance criteria

1. THE README SHALL state that the BroadcastChannel link simulates a connection between browser tabs on one device and is not a real network.

### Requirement 15: IndexedDB schema

**User Story:** As a developer, I want a defined IndexedDB schema, so that state can be saved and loaded consistently.

#### Acceptance criteria

1. THE storage layer SHALL use an IndexedDB database named `"pulse"` with an object store `"messages"` keyed by `id`, where each record has a field `area` whose value is `"outbox"`, `"sent"` or `"inbox"`, and an object store `"settings"` keyed by `name`, holding entries for `"device"` and `"online"`.

### Requirement 16: Save queue

**User Story:** As a developer, I want writes to IndexedDB to happen in order and survive individual failures, so that one bad write does not corrupt the rest of the saved state.

#### Acceptance criteria

1. THE Save_Queue SHALL run writes to IndexedDB one at a time, in the order they were requested.
2. IF a write in the Save_Queue fails THEN the Save_Queue SHALL continue running the writes requested after it.

### Requirement 17: State round trip

**User Story:** As a user, I want my queue and inbox to be exactly as I left them after closing and reopening Pulse, so that nothing is lost between sessions.

#### Acceptance criteria

1. WHEN `loadState` is called after a State has been saved THEN the storage layer SHALL return a State equal to the one last saved, including every message's status, the Attempts map and the NextAt map.

### Requirement 18: Tolerate unreadable records

**User Story:** As a user, I want a single corrupted record to not take down my whole queue, so that one bad write does not cost me every other message.

#### Acceptance criteria

1. IF a stored record cannot be read while loading THEN the storage layer SHALL skip that record and SHALL continue loading the remaining records.
