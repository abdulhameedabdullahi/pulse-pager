# Implementation Plan: offline-queue

## Overview

Convert the feature design into a series of prompts for a code-generation LLM that will implement each step with incremental progress. Make sure that each prompt builds on the previous prompts, and ends with wiring things together. There should be no hanging or orphaned code that isn't integrated into a previous step. Focus ONLY on tasks that involve writing, modifying, or testing code.

Implementation language: TypeScript, matching the existing `src/domain` code.

## Tasks

- [x] 1. Define sync and transport types
  - Create `src/sync/types.ts` with `State`, `Event`, `Envelope`, `Effect`, `StepResult`, importing `Message` and `Status` from `src/domain/types`
  - Create `src/transport/types.ts` re-exporting `Envelope` and defining the `Transport` interface (`send`, `onReceive`, `setOnline`, `isOnline`)
  - _Requirements: 1, 2, 5, 6, 7, 8, 9, 10, 11, 12_

- [x] 2. Implement engine events 1 to 5 (SEND_REQUESTED, WENT_ONLINE, WENT_OFFLINE, TICK, SEND_RESULT)
  - [x] 2.1 Implement SEND_REQUESTED, WENT_ONLINE and WENT_OFFLINE in `src/sync/engine.ts`
    - `SEND_REQUESTED` appends the message to `outbox` with status `"queued"`, sets `nextAt` to `createdAt`, returns a `persist` effect, and behaves the same online or offline
    - `WENT_ONLINE` sets `online: true` and returns a `transmit` effect with a `HELLO` envelope; `WENT_OFFLINE` sets `online: false`
    - _Requirements: 1.1, 1.2, 1.3, 10.1, 10.2_

  - [ ]* 2.2 Write property test for Property 1 and part of Property 11
    - **Property 1: Send request queues without loss, online or offline**
    - **Validates: Requirements 1.1, 1.2, 1.3**

  - [x] 2.3 Implement TICK in `src/sync/engine.ts`
    - While offline, return no effects; while online, select messages in `outbox`/`sent` with status `"queued"` or `"sent"` and `nextAt <= now`, order them with `drainOrder` from `src/domain`, and transmit at most 20 as `MESSAGE` envelopes
    - _Requirements: 2.1, 3.1, 3.2_

  - [ ]* 2.4 Write property tests for Property 2 and Property 3
    - **Property 2: Offline silence**
    - **Validates: Requirements 2.1**
    - **Property 3: Tick drains due messages in drain order, bounded at 20**
    - **Validates: Requirements 3.1, 3.2**

  - [x] 2.5 Implement SEND_RESULT in `src/sync/engine.ts`
    - On `ok: true`, move a queued message from `outbox` to `sent` using `advanceStatus` from `src/domain`, and set `nextAt` using `nextRetryAt`
    - On `ok: false`, keep the message in place, increment `attempts`, and set `nextAt` using `nextRetryAt`
    - _Requirements: 4.1, 4.2_

  - [ ]* 2.6 Write property test for Property 4
    - **Property 4: Send result moves or retries with the domain's retry schedule**
    - **Validates: Requirements 4.1, 4.2**

- [x] 3. Checkpoint - ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement engine events 6 to 10 (ENVELOPE_RECEIVED, USER_READ, USER_ACK)
  - [x] 4.1 Implement ENVELOPE_RECEIVED for MESSAGE envelopes in `src/sync/engine.ts`
    - For a `MESSAGE` addressed to `state.device`, call `receive` from `src/domain`, update `inbox`, and return a `transmit` effect with a `"delivered"` `STATUS` envelope, including on a duplicate
    - Ignore a `MESSAGE` addressed to another device
    - _Requirements: 6.1, 6.2, 6.3_

  - [ ]* 4.2 Write property tests for Property 6 and Property 7
    - **Property 6: Receiving a message is idempotent and delivery is always acknowledged**
    - **Validates: Requirements 6.1, 6.2**
    - **Property 7: A message addressed to another device is ignored**
    - **Validates: Requirements 6.3**

  - [x] 4.3 Implement ENVELOPE_RECEIVED for STATUS envelopes in `src/sync/engine.ts`
    - For a `STATUS` envelope matching a message in `sent`, apply it with `advanceStatus` only if its status is later than the message's current status; otherwise ignore with no error
    - Rely on the `TICK` status filter so a `"delivered"`-or-later message is never transmitted again
    - _Requirements: 7.1, 7.2, 7.3_

  - [ ]* 4.4 Write property test for Property 8
    - **Property 8: Status updates never move a message backward**
    - **Validates: Requirements 7.1, 7.2, 7.3**

  - [x] 4.5 Implement USER_READ and USER_ACK in `src/sync/engine.ts`
    - `USER_READ` moves an inbox message to `"read"` via `advanceStatus`, returns a `"read"` `STATUS` transmit and a `persist` effect
    - `USER_ACK` moves an inbox message to `"acknowledged"` via `advanceStatus` (through `"read"` first if needed), returns an `"acknowledged"` `STATUS` transmit and a `persist` effect
    - _Requirements: 8.1, 8.2_

  - [ ]* 4.6 Write property test for Property 9
    - **Property 9: Read and acknowledge advance the inbox message and notify the sender**
    - **Validates: Requirements 8.1, 8.2**

  - [x] 4.7 Implement ENVELOPE_RECEIVED for HELLO envelopes in `src/sync/engine.ts`
    - Set `nextAt` to `now` for every message in `outbox` and `sent` whose `to` equals the hello's `device`
    - _Requirements: 9.1_

  - [ ]* 4.8 Write property tests for Property 5, Property 10 and the rest of Property 11
    - **Property 5: No message is ever lost**
    - **Validates: Requirements 5.1, 5.2**
    - **Property 10: Hello resets retry time only for messages addressed to the sender of the hello**
    - **Validates: Requirements 9.1**
    - **Property 11: Online and offline transitions are reflected and announced**
    - **Validates: Requirements 10.1, 10.2**

  - [x] 4.9 Create `src/sync/index.ts` exporting `step` and the types from `src/sync/types.ts`

- [x] 5. Checkpoint - ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Build the fake transport test utility
  - [x] 6.1 Create `src/test-utils/fakeTransport.ts`
    - Implement an in-memory `Transport` with configurable drop, duplicate and reorder probabilities and an online/offline toggle, for use by end-to-end and model-based tests
    - _Requirements: 2, 11, 12_

- [ ] 7. Write end-to-end and model-based engine tests
  - [ ]* 7.1 Write end-to-end property test (E5) using the fake transport
    - Connect two engines through `src/test-utils/fakeTransport.ts`; after enough `TICK`s with both online, every sent message appears exactly once in the receiver's inbox and reaches delivered or later at the sender
    - _Requirements: 3.1, 4.1, 6.1, 6.2, 7.1, 7.3, 9.1_

  - [ ]* 7.2 Write forward-only property test (E7) for arbitrary STATUS envelope orderings
    - Apply random sequences of `STATUS` envelopes for the same message id in random orders and assert the status index never decreases
    - _Requirements: 7.1, 7.2, 7.3_

  - [ ]* 7.3 Write model-based property test (E8) for the engine
    - Extend `src/test-utils/referenceModel.ts` with a simplified outbox/sent/inbox membership model; run random command sequences against `step` and the model and assert agreement on membership after each command
    - _Requirements: 1.1, 4.1, 4.2, 5.1, 5.2, 6.1, 6.3, 7.1, 7.2_

- [x] 8. Checkpoint - ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Implement the BroadcastChannel transport and its test
  - [x] 9.1 Implement `src/transport/broadcast.ts`
    - `BroadcastTransport` using channel name `"pulse-link"`, accepting an injectable `BroadcastChannel`-shaped constructor argument for testing
    - `send` returns `{ ok: false }` and does not post while offline; posts and returns `{ ok: true }` while online; incoming envelopes are ignored while offline
    - _Requirements: 11.1, 11.2, 11.3, 12.1_

  - [ ]* 9.2 Write unit tests for the BroadcastChannel transport using a fake BroadcastChannel
    - Cover offline `send` returning `{ ok: false }` without posting, offline incoming envelopes being ignored, and online `send` posting and returning `{ ok: true }`
    - _Requirements: 11.1, 11.2, 11.3, 12.1_

- [x] 10. Implement the transport runner
  - [x] 10.1 Implement `src/transport/runner.ts`
    - A clock-driven runner, kept under 80 lines, that is the only component reading the clock to drive `TICK` events, feeds `ENVELOPE_RECEIVED` events from the transport into the engine, applies `transmit` effects by calling the transport (dispatching a synthetic `SEND_RESULT` from a `MESSAGE` transmit's outcome), and calls an injected `onPersist` callback for `persist` effects
    - _Requirements: 13.1, 13.2, 13.3_

- [x] 11. Checkpoint - ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Implement storage: schema and save queue
  - [x] 12.1 Implement `src/storage/db.ts`
    - Open an `idb` database named `"pulse"` with object store `"messages"` (key path `id`, records tagged with `area`) and object store `"settings"` (key path `name`, holding `"device"` and `"online"`)
    - _Requirements: 15.1_

  - [x] 12.2 Implement `src/storage/saveQueue.ts`
    - A `SaveQueue` class that runs enqueued writes one at a time in request order and continues running later writes after an earlier write fails
    - _Requirements: 16.1, 16.2_

  - [ ]* 12.3 Write property test for Property 12
    - **Property 12: Save queue preserves write order and tolerates failures**
    - **Validates: Requirements 16.1, 16.2**

- [x] 13. Implement storage: state save and load
  - [x] 13.1 Implement `src/storage/state.ts`
    - `saveState` enqueues writes for every message (tagged with `area`, `attempts` and `nextAt`) and the two settings records onto a shared `SaveQueue`
    - `loadState` reads all `"messages"` and `"settings"` records, skipping any record that fails to read or decode, and reconstructs `State` including `attempts` and `nextAt`
    - _Requirements: 15.1, 17.1, 18.1_

  - [ ]* 13.2 Write property tests for Property 13 and Property 14
    - **Property 13: Saved state round-trips**
    - **Validates: Requirements 17.1**
    - **Property 14: Unreadable records are skipped on load**
    - **Validates: Requirements 18.1**

- [x] 14. Checkpoint - ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Extend the purity scan to src/sync and update the README
  - [x] 15.1 Add `src/sync/purity.test.ts`
    - Reuse `findForbiddenReferences` from `src/test-utils/purityScan.ts` against every non-test file in `src/sync`, and check that no import resolves to `src/storage`, `src/transport` or `src/ui` (imports from `src/domain` are allowed)
    - _Requirements: 13.1_

  - [x] 15.2 Update `README.md`
    - State that the BroadcastChannel link simulates a connection between browser tabs on one device and is not a real network
    - _Requirements: 14.1_

- [x] 16. Final checkpoint - ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional test tasks and can be skipped for a faster MVP; they are not implemented as part of this planning workflow.
- Each task references specific requirement numbers for traceability back to `requirements.md`.
- Checkpoints give natural points to confirm all tests pass before continuing.
- Property tests validate the universal correctness properties defined in `design.md`; unit and integration tests cover the BroadcastChannel transport, the IndexedDB schema, the runner's line count, and the README disclosure.
- No file in `src/domain` is modified; `src/sync` and `src/storage` only import from it.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3"] },
    { "id": 3, "tasks": ["2.4", "2.5"] },
    { "id": 4, "tasks": ["2.6"] },
    { "id": 5, "tasks": ["3"] },
    { "id": 6, "tasks": ["4.1"] },
    { "id": 7, "tasks": ["4.2", "4.3"] },
    { "id": 8, "tasks": ["4.4", "4.5"] },
    { "id": 9, "tasks": ["4.6", "4.7"] },
    { "id": 10, "tasks": ["4.8"] },
    { "id": 11, "tasks": ["4.9"] },
    { "id": 12, "tasks": ["5"] },
    { "id": 13, "tasks": ["6.1"] },
    { "id": 14, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 15, "tasks": ["8"] },
    { "id": 16, "tasks": ["9.1"] },
    { "id": 17, "tasks": ["9.2"] },
    { "id": 18, "tasks": ["10.1"] },
    { "id": 19, "tasks": ["11"] },
    { "id": 20, "tasks": ["12.1"] },
    { "id": 21, "tasks": ["12.2"] },
    { "id": 22, "tasks": ["12.3"] },
    { "id": 23, "tasks": ["13.1"] },
    { "id": 24, "tasks": ["13.2"] },
    { "id": 25, "tasks": ["14"] },
    { "id": 26, "tasks": ["15.1", "15.2"] },
    { "id": 27, "tasks": ["16"] }
  ]
}
```
