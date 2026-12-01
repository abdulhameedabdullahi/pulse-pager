# Design Document

## Feature: offline-queue

## Overview

This feature adds three layers around the pure message-rules domain (`src/domain`):

- `src/sync`: a pure reducer, `step(state, event) -> { state, effects }`, that decides what a device should do next: queue, retry, transmit, accept incoming envelopes, and move inbox messages through read/acknowledged. It calls `createMessage`-produced messages, `advanceStatus`, `receive`, `drainOrder` and `nextRetryAt` from `src/domain`, and never re-implements their rules.
- `src/transport`: a `Transport` interface and a `BroadcastChannel` implementation that simulates a link between two browser tabs, plus a small runner that is the only place that reads the clock.
- `src/storage`: IndexedDB persistence (via `idb`) for the engine's `State`, with a save queue that serializes writes.

Out of scope: UI, React, screens, and any change to `src/domain` other than importing from it.

## Design decisions (resolving open questions)

**"Addressed to this device."** `src/domain/types.ts` already gives every `Message` a `to` field. "Addressed to this device" means `envelope.message.to === state.device` for a `MESSAGE` envelope, and, for a `HELLO` envelope, "messages addressed to that device" means `message.to === envelope.device` for messages the Sync_Engine is tracking in `outbox`/`sent`. No wrapper or change to `src/domain/types.ts` is needed.

**How the engine handles domain `Result` errors.** Every domain call (`advanceStatus`, `receive`, `nextRetryAt`) returns a `Result<T>`. The Sync_Engine checks `result.ok` after every call:
- If `ok: true`, it uses `result.value` to build the next state.
- If `ok: false` (for example, `advanceStatus` returning `BAD_TRANSITION` for an out-of-order `STATUS` envelope, which Requirement 7.2 expects to be ignored), the Sync_Engine leaves the relevant message and the rest of the state unchanged for that event and returns no effect for that part of the update. The Sync_Engine's own `step` function always returns `{ state, effects }` (never a `Result`) because `step` cannot itself fail; domain errors are a normal, expected input the reducer already knows how to ignore. This keeps `step`'s signature simple for the transport runner, which always gets back a next state and an effect list.

**Purity rules extend to `src/sync`.** The same forbidden-reference and forbidden-import scan used for `src/domain` (Requirement 8 of message-rules, `src/test-utils/purityScan.ts`) is run again over `src/sync/*.ts` (excluding `*.test.ts`), with one adjustment: `src/sync` is allowed to import from `src/domain`, but not from `src/storage`, `src/transport` or `src/ui`. `src/sync` must not reference `Date.now`, `new Date(`, `Math.random`, `window`, `document`, `indexedDB`, `localStorage`, `setTimeout` or `setInterval`; `now` always arrives as an event field.

**Plain-language copy rules.** This feature has no UI, so the plain-language and design-pulse steering rules do not apply to any file created here.

## Architecture

```
src/domain        (existing, unchanged, imported from)
src/sync
  types.ts        State, Event, Effect
  engine.ts       step(state, event)
  index.ts        public exports
src/transport
  types.ts        Envelope, Transport
  broadcast.ts     BroadcastTransport (BroadcastChannel implementation)
  runner.ts       thin clock-driven glue between Transport and Sync_Engine
src/storage
  db.ts           idb schema, openDb
  saveQueue.ts    save queue (serialized writes)
  state.ts        saveState, loadState
src/test-utils
  fakeTransport.ts   in-memory Transport for tests (drop/duplicate/reorder/offline)
  (existing files reused: arbitraries.ts, referenceModel.ts, purityScan.ts)
```

```mermaid
flowchart LR
  Runner -->|events| Engine[Sync_Engine.step]
  Engine -->|transmit effect| Runner
  Runner -->|send| Transport
  Transport -->|onReceive| Runner
  Runner -->|ENVELOPE_RECEIVED event| Engine
  Engine -->|persist effect| Runner
  Runner -->|saveState| Storage[(IndexedDB)]
  Storage -->|loadState| Runner
```

## Components and Interfaces

### `src/sync/types.ts`

```ts
import type { Message, Status } from "../domain/types";

export interface State {
  readonly device: string;
  readonly online: boolean;
  readonly outbox: readonly Message[];
  readonly sent: readonly Message[];
  readonly inbox: readonly Message[];
  readonly attempts: Readonly<Record<string, number>>;
  readonly nextAt: Readonly<Record<string, number>>;
}

export type Envelope =
  | { readonly kind: "MESSAGE"; readonly message: Message }
  | { readonly kind: "STATUS"; readonly id: string; readonly status: Status; readonly at: number }
  | { readonly kind: "HELLO"; readonly device: string };

export type Event =
  | { readonly type: "SEND_REQUESTED"; readonly message: Message }
  | { readonly type: "WENT_ONLINE"; readonly now: number }
  | { readonly type: "WENT_OFFLINE" }
  | { readonly type: "TICK"; readonly now: number }
  | { readonly type: "SEND_RESULT"; readonly id: string; readonly ok: boolean; readonly now: number }
  | { readonly type: "ENVELOPE_RECEIVED"; readonly envelope: Envelope; readonly now: number }
  | { readonly type: "USER_READ"; readonly id: string; readonly now: number }
  | { readonly type: "USER_ACK"; readonly id: string; readonly now: number };

export type Effect =
  | { readonly kind: "transmit"; readonly envelope: Envelope }
  | { readonly kind: "persist" };

export interface StepResult {
  readonly state: State;
  readonly effects: readonly Effect[];
}
```

`State` and `Event` fields are plain data; `now` is always supplied by the caller, matching the domain's `createMessage`/`advanceStatus`/`receive` convention. `SEND_REQUESTED` carries an already-constructed `Message` (built by the caller with `createMessage`), so the Sync_Engine itself never calls `createMessage` and never needs an id generator.

### `src/sync/engine.ts`: `step(state, event): StepResult`

Max transmits per tick: `const MAX_TRANSMITS_PER_TICK = 20;`

High-level behavior per event, built entirely from domain functions plus plain array/record updates:

- **SEND_REQUESTED** (Req 1): append `event.message` (status `"queued"`) to `outbox`; set `nextAt[message.id] = message.createdAt`; return `persist`. Works the same whether `online` is true or false (Req 1.3) — `online` is not read for this event.
- **WENT_ONLINE** (Req 10.1): `online: true`; return `transmit` of `{ kind: "HELLO", device: state.device }`.
- **WENT_OFFLINE** (Req 10.2): `online: false`; no effects.
- **TICK** (Req 3): if `!state.online`, no effects (Req 2). Otherwise, collect messages from `outbox` and `sent` with status `"queued"` or `"sent"` and `nextAt[id] <= now`; sort with `drainOrder`; take the first 20; for each, return one `transmit` of `{ kind: "MESSAGE", message }`. The reducer does not change `nextAt` or `attempts` on `TICK` itself — the next retry time is only set by `SEND_RESULT` (Req 4) or `HELLO` (Req 9), so a message stays Due until its send is resolved.
- **SEND_RESULT** (Req 4): look up the message by `id` in `outbox` (or, if not found, in `sent`, to tolerate a late result for a message already moved).
  - `ok: true` and found in `outbox`: call `advanceStatus(message, "sent", now)`. If `ok`, move the result into `sent`, remove it from `outbox`, and set `nextAt[id] = nextRetryAt(attempts[id] ?? 0, now).value`. If `advanceStatus` errors (defensive; should not happen for a queued message), leave state unchanged for that message.
  - `ok: true` and already in `sent`: treat as a confirmation of a resend; set `nextAt[id] = nextRetryAt(attempts[id] ?? 0, now).value` without changing status again.
  - `ok: false`: increment `attempts[id]` by 1 and set `nextAt[id] = nextRetryAt(attempts[id], now).value`, leaving the message in its current list and status.
- **ENVELOPE_RECEIVED** (Req 6, 7, 9):
  - `MESSAGE`: if `envelope.message.to !== state.device`, ignore (Req 6.3). Otherwise call `receive(state.inbox, envelope.message, now)`; replace `inbox` with `result.value.inbox` (identical reference when `duplicate` is true, per the domain contract); return `transmit` of `{ kind: "STATUS", id: envelope.message.id, status: "delivered", at: now }` either way (Req 6.1, 6.2).
  - `STATUS`: find the message by `id` in `sent` (status updates only apply to the sender's own `sent` list, per Req 7.1, which scopes this to "a message in sent"). If not found, ignore. Compare `STATUS_ORDER.indexOf(envelope.status)` to the message's current status index; if strictly later, call `advanceStatus(message, envelope.status, now)` and, if `ok`, replace the message in `sent`. If the incoming status is earlier than, equal to, or not a valid forward step (including an attempt to jump more than one step, which `advanceStatus` itself rejects with `BAD_TRANSITION`), ignore with no error (Req 7.2). A message at `"delivered"` or later is simply never selected by `TICK`'s status filter (`"queued"`/`"sent"` only), which is how Req 7.3 holds structurally.
  - `HELLO`: for every message in `outbox` and `sent` whose `to === envelope.device`, set `nextAt[id] = now` (Req 9).
- **USER_READ** (Req 8.1): find the message by `id` in `inbox`; call `advanceStatus(message, "read", now)`; if `ok`, replace it in `inbox`, return `transmit` of `{ kind: "STATUS", id, status: "read", at: now }` and `persist`. If `advanceStatus` errors (for example, already read or later), return no effects and leave state unchanged.
- **USER_ACK** (Req 8.2): find the message by `id` in `inbox`. If its status is `"delivered"`, `advanceStatus(message, "acknowledged", now)` already yields the read-then-acknowledged double history entry (reusing the domain's delivered→acknowledged rule); if its status is already `"read"`, the same call advances read→acknowledged directly. Either way, on `ok`, replace it in `inbox`, return `transmit` of `{ kind: "STATUS", id, status: "acknowledged", at: now }` and `persist`. On error, no effects, state unchanged.

All updates build new arrays/records; nothing is mutated in place, matching the domain's immutability convention and keeping `step` safe to call repeatedly with the same input.

### `src/transport/types.ts`

```ts
import type { Envelope } from "../sync/types";

export type { Envelope };

export interface Transport {
  send(envelope: Envelope): { readonly ok: boolean };
  onReceive(handler: (envelope: Envelope) => void): void;
  setOnline(online: boolean): void;
  isOnline(): boolean;
}
```

### `src/transport/broadcast.ts`: `BroadcastTransport`

Wraps a single `BroadcastChannel("pulse-link")` (Req 11.1). Internal `online` flag, initially `false`.

- `send(envelope)`: if `!online`, return `{ ok: false }` without posting (Req 11.2). If `online`, `channel.postMessage(envelope)` and return `{ ok: true }` (Req 12.1).
- `onReceive(handler)`: stores `handler`; the channel's `onmessage` callback calls `handler(event.data)` only if `online` is currently true (Req 11.3 — incoming envelopes are ignored while offline).
- `setOnline(online)`: sets the internal flag.
- `isOnline()`: returns the internal flag.

The constructor accepts an optional `BroadcastChannel`-shaped object (constructor-injected) so tests can supply a fake implementation without touching the real browser API.

### `src/transport/runner.ts`

A thin function, e.g. `createRunner(transport, initialState, { onPersist, now }): { dispatch, stop }`, kept under 80 lines (Req 13.3):

- Owns the current `State` in a closure variable.
- Subscribes to `transport.onReceive` and dispatches `ENVELOPE_RECEIVED` events with `now()`.
- Starts a single `setInterval` (the only clock read in the transport/sync layers) that dispatches `TICK` events with `now()`.
- Exposes `dispatch(event)` for `SEND_REQUESTED`, `USER_READ`, `USER_ACK`, `WENT_ONLINE`, `WENT_OFFLINE`, which also calls `transport.setOnline` for the online/offline events.
- After every `step` call, applies effects in order: a `transmit` effect calls `transport.send(envelope)` and, for a `MESSAGE` transmit, dispatches a synthetic `SEND_RESULT` event with the returned `ok`; a `persist` effect calls the injected `onPersist(state)` callback (wired to `src/storage` by the caller, not by the runner itself, so the runner has no direct dependency on IndexedDB).

### `src/storage/db.ts`

Uses `idb`'s `openDB` to open database `"pulse"` (Req 15.1):
- Object store `"messages"`, key path `id`; each stored record is `{ ...message, area: "outbox" | "sent" | "inbox" }`.
- Object store `"settings"`, key path `name`; two records, `{ name: "device", value: device }` and `{ name: "online", value: online }`.

### `src/storage/saveQueue.ts`

A `SaveQueue` class with `enqueue(write: () => Promise<void>): void`. Keeps an internal `Promise` chain: each call appends `.then(() => write().catch(() => {}))` so writes run strictly one at a time, in request order (Req 16.1), and a rejected write is swallowed so it does not stop the chain (Req 16.2). Exposes `flush(): Promise<void>` (returns the current tail promise) for tests to wait for pending writes.

### `src/storage/state.ts`

- `saveState(db, state)`: enqueues one write per changed record — all messages across `outbox`/`sent`/`inbox` tagged with their `area`, plus the two settings records — onto a shared `SaveQueue`.
- `loadState(db)`: reads all `"messages"` records and all `"settings"` records, skipping (via try/catch per record) any record that throws while being read or decoded (Req 18.1), and reconstructs `State`, including `attempts` and `nextAt` stored as extra fields on each message record (e.g. `{ ...message, area, attempts, nextAt }`), so `loadState` returns a `State` equal to the one last saved (Req 17.1).

## Data Models

Reused from `src/domain/types.ts`: `Message`, `Status`, `Priority`, `Result`. No new domain types are introduced. New types (`State`, `Event`, `Envelope`, `Effect`, `StepResult`) live in `src/sync/types.ts` as shown above and are re-exported, along with `step`, from `src/sync/index.ts`. `Transport` lives in `src/transport/types.ts`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Send request queues without loss, online or offline

For any `State` and any valid `Message`, applying a `SEND_REQUESTED` event with that message adds it to `outbox` with status `"queued"`, sets its `nextAt` to its `createdAt`, and returns a `persist` effect, regardless of whether `state.online` is true or false.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: Offline silence

For any `State` with `online: false` and any `Event`, `step(state, event)` never returns a `transmit` effect.

**Validates: Requirements 2.1**

### Property 3: Tick drains due messages in drain order, bounded at 20

For any online `State` and any `now`, the sequence of `MESSAGE` envelopes transmitted by a `TICK` event equals the first 20 elements of `drainOrder` applied to the messages in `outbox` and `sent` with status `"queued"` or `"sent"` and `nextAt <= now`.

**Validates: Requirements 3.1, 3.2**

### Property 4: Send result moves or retries with the domain's retry schedule

For any `State` containing a queued message and any `now`, a `SEND_RESULT` event with `ok: true` moves the message into `sent` with status `"sent"` and sets its `nextAt` to `nextRetryAt(attempt, now)`; a `SEND_RESULT` event with `ok: false` leaves the message where it is, increments its attempt count by 1, and sets its `nextAt` to `nextRetryAt(newAttempt, now)`.

**Validates: Requirements 4.1, 4.2**

### Property 5: No message is ever lost

For any sequence of events applied in order starting from an initial `State`, every message that has ever been added by a `SEND_REQUESTED` or `ENVELOPE_RECEIVED` event is still present, by id, in `outbox`, `sent` or `inbox` after every event in the sequence, and a message present in `outbox` only ever leaves it by appearing in `sent`.

**Validates: Requirements 5.1, 5.2**

### Property 6: Receiving a message is idempotent and delivery is always acknowledged

For any `State` and any `Message` addressed to `state.device`, applying the same `ENVELOPE_RECEIVED` `MESSAGE` event twice in a row leaves `inbox` after the second application deep-equal to `inbox` after the first, and both applications return a `transmit` effect with a `STATUS` envelope of status `"delivered"` for that message's id.

**Validates: Requirements 6.1, 6.2**

### Property 7: A message addressed to another device is ignored

For any `State` and any `MESSAGE` envelope whose `message.to` is not `state.device`, `step` returns the input state unchanged and no effects.

**Validates: Requirements 6.3**

### Property 8: Status updates never move a message backward

For any `State` containing a message in `sent` and any sequence of `STATUS` envelopes for that message's id applied in any order, the message's status index in `STATUS_ORDER` never decreases across the sequence, and a message once at `"delivered"` or later is never selected for transmission by a subsequent `TICK`.

**Validates: Requirements 7.1, 7.2, 7.3**

### Property 9: Read and acknowledge advance the inbox message and notify the sender

For any `State` containing an inbox message at status `"delivered"` or `"read"`, `USER_READ` (when the message is `"delivered"`) moves it to `"read"` and returns a `"read"` `STATUS` transmit plus a `persist` effect, and `USER_ACK` moves it to `"acknowledged"` (via `"read"` first if it was still `"delivered"`) and returns an `"acknowledged"` `STATUS` transmit plus a `persist` effect.

**Validates: Requirements 8.1, 8.2**

### Property 10: Hello resets retry time only for messages addressed to the sender of the hello

For any `State` with messages in `outbox` and `sent` addressed to a mix of devices, an `ENVELOPE_RECEIVED` `HELLO` event from device `D` sets `nextAt` to the event's `now` for exactly the messages whose `to` equals `D`, and leaves every other message's `nextAt` unchanged.

**Validates: Requirements 9.1**

### Property 11: Online and offline transitions are reflected and announced

For any `State`, a `WENT_ONLINE` event produces a next state with `online: true` and a `transmit` effect carrying a `HELLO` envelope for `state.device`; a `WENT_OFFLINE` event produces a next state with `online: false` and no effects.

**Validates: Requirements 10.1, 10.2**

### Property 12: Save queue preserves write order and tolerates failures

For any sequence of writes, some of which are set up to fail, enqueuing them on a `SaveQueue` runs them in the order enqueued, and every non-failing write completes even when an earlier write in the sequence fails.

**Validates: Requirements 16.1, 16.2**

### Property 13: Saved state round-trips

For any `State`, saving it with `saveState` and then loading it with `loadState` returns a `State` deep-equal to the original, including `attempts` and `nextAt`.

**Validates: Requirements 17.1**

### Property 14: Unreadable records are skipped on load

For any `State` and any one corrupted message record, `loadState` returns a `State` containing every other original record and omitting only the corrupted one, without throwing.

**Validates: Requirements 18.1**

## Error Handling

The Sync_Engine's `step` never throws and always returns `{ state, effects }`. Domain-level errors (`advanceStatus` returning `BAD_TRANSITION`, for example for an out-of-order `STATUS` envelope) are expected inputs, not exceptional cases: the engine checks each `Result.ok` and, on `false`, leaves the affected part of the state unchanged and emits no effect for that part of the update, per the "handles domain `Result` errors" decision above.

`BroadcastTransport.send` never throws; it returns `{ ok: false }` whenever a message cannot be sent (channel closed, offline). `SaveQueue` catches a rejected write and resolves its slot anyway, so a storage failure never propagates to the caller or stalls later writes. `loadState` catches per-record read/decode failures and skips only the offending record.

## Testing Strategy

**Unit and integration tests** cover specific examples and wiring:
- `BroadcastTransport` offline behavior (Req 11, 12) against a fake `BroadcastChannel` in `src/test-utils`: `send` while offline returns `{ ok: false }` and does not call `postMessage`; incoming messages are not forwarded to `onReceive` handlers while offline; `send` while online calls `postMessage` and returns `{ ok: true }`.
- A schema/example test opening a fake-indexeddb-backed database and checking the `"messages"` and `"settings"` store names and key paths (Req 15.1).
- A line-count check on `src/transport/runner.ts` (Req 13.3).
- A README text check for the simulation disclosure (Req 14.1).

**Property tests** use fast-check (`src/sync/*.test.ts`, `src/storage/*.test.ts`), each run at least 100 times (configured globally in `src/test-utils/setup.ts`), each tagged with a comment referencing its design property:

| Property | Test file | Req |
|---|---|---|
| 1 Send queues without loss | `src/sync/engine.test.ts` | 1 |
| 2 Offline silence (E2) | `src/sync/engine.test.ts` | 2 |
| 3 Drain order and 20-cap (E3) | `src/sync/engine.test.ts` | 3 |
| 4 Send result updates retry state | `src/sync/engine.test.ts` | 4 |
| 5 No loss (E1) | `src/sync/engine.test.ts` | 5 |
| 6 Idempotent receive | `src/sync/engine.test.ts` | 6.1, 6.2 |
| 7 Wrong-device ignore | `src/sync/engine.test.ts` | 6.3 |
| 8 Forward-only and no resend after delivered (E4, E7) | `src/sync/engine.test.ts` | 7 |
| 9 Read/acknowledge | `src/sync/engine.test.ts` | 8 |
| 10 Hello resets retry | `src/sync/engine.test.ts` | 9 |
| 11 Online/offline transitions | `src/sync/engine.test.ts` | 10 |
| 12 Save queue order and resilience | `src/storage/saveQueue.test.ts` | 16 |
| 13 State round trip (E6) | `src/storage/state.test.ts` | 17 |
| 14 Unreadable record skipped | `src/storage/state.test.ts` | 18 |

Two further property tests go beyond a single numbered requirement and validate end-to-end and model-based behavior described in the PROPERTY-BASED TESTS section of the brief:

- **E5 End-to-end delivery** (`src/sync/endToEnd.test.ts`): two engines, each with its own `State`, connected through a fake `Transport` in `src/test-utils/fakeTransport.ts` that can drop, duplicate, reorder envelopes and toggle offline. Running enough `TICK`s with both sides online, for any sequence of sent messages, every message appears exactly once (by id) in the receiver's `inbox` and reaches `"delivered"` or later in the sender's `sent`.
- **E8 Model-based** (`src/sync/model.test.ts`): fast-check commands run against both the real `step` reducer and a simplified reference model (extending `src/test-utils/referenceModel.ts`) that tracks which list (`outbox`/`sent`/`inbox`) each message id is in; after each command, the two agree on membership.

`src/test-utils/fakeTransport.ts` is new: an in-memory `Transport` implementation, configurable with drop/duplicate/reorder probabilities and an online/offline toggle, used by the E5 test and reusable by future integration tests.

**Purity scan.** `src/sync/purity.test.ts` reuses `findForbiddenReferences` from `src/test-utils/purityScan.ts` against every non-test file in `src/sync`, with the import check's allow-list extended to permit `src/domain` (see "Design decisions" above).
