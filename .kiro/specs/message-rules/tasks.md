# Implementation plan: message-rules

- [ ] 1. Define domain types
  - Create `src/domain/types.ts` with `Priority`, `Status`, `HistoryEntry`, `Message`, `ErrorCode`, `Result<T>`, `CreateMessageInput`
  - Add `ok` and `err` helpers, `PRIORITY_RANK` and `STATUS_ORDER`
  - _Requirements: 1, 2, 3, 4, 5, 6, 7_

- [ ] 2. Implement createMessage
  - Create `src/domain/createMessage.ts`
  - Trim the body, then check `EMPTY_BODY`, `BODY_TOO_LONG` (> 140), `BAD_PRIORITY` in that order
  - On success return status `"queued"` with one history entry at `now`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [ ] 3. Implement advanceStatus
  - Create `src/domain/advanceStatus.ts`
  - Allow only the next status in `STATUS_ORDER`, plus delivered → acknowledged, which appends `"read"` then `"acknowledged"`
  - Return `BAD_TRANSITION` for backward, repeated or other skipped transitions, including acknowledging before delivery; never mutate the input
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1_

- [ ] 4. Implement receive
  - Create `src/domain/receive.ts`
  - Return `{ ok: false, error: "DUPLICATE", value: inbox }` when the id is already present
  - Otherwise append the message with status `"delivered"` and a `"delivered"` history entry at `now`
  - _Requirements: 4.1, 4.2_

- [ ] 5. Implement orderInbox
  - Create `src/domain/ordering.ts` with `orderInbox`
  - Sort a copy by priority rank, then newest `createdAt` first, then id ascending
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [ ] 6. Implement drainOrder
  - Add `drainOrder` to `src/domain/ordering.ts`
  - Sort a copy by priority rank, then oldest `createdAt` first, then id ascending
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [ ] 7. Implement nextRetryAt
  - Create `src/domain/retry.ts` with `RETRY_SCHEDULE_MS = [1000, 2000, 4000, 8000, 16000, 32000, 60000]`
  - Clamp and floor `attempt` into the schedule, return `now + delay`
  - _Requirements: 7.1, 7.2, 7.3_

- [ ] 8. Property test P1: body rule
  - Add `arbBody` and `arbPriority` to `src/test-utils/arbitraries.ts`
  - In `src/domain/createMessage.test.ts`, assert rejection of strings that are empty after trimming or longer than 140, and acceptance with trimmed storage otherwise (≥ 100 runs)
  - _Requirements: 1.1, 1.2, 1.3, 1.5_

- [ ] 9. Property test P2: forward-only
  - Add `arbStatus` and `arbMessage` to `src/test-utils/arbitraries.ts`
  - In `src/domain/advanceStatus.test.ts`, apply random sequences of `advanceStatus` calls and assert the status index never decreases and failed calls leave the message unchanged (≥ 100 runs)
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1_

- [ ] 10. Property test P3: idempotent receive
  - In `src/domain/receive.test.ts`, assert that receiving the same message N times gives an inbox equal to receiving it once (≥ 100 runs)
  - _Requirements: 4.1, 4.2_

- [ ] 11. Property test P4: inbox order
  - Add `arbMessages` (unique ids, repeated `createdAt` values) to `src/test-utils/arbitraries.ts`
  - In `src/domain/ordering.test.ts`, assert `orderInbox` output is sorted by rank, then newest first, then id, and is a permutation of the input (≥ 100 runs)
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [ ] 12. Property test P5: drain order
  - In `src/domain/ordering.test.ts`, assert `drainOrder` output is sorted by rank, then oldest first, then id, and is a permutation of the input (≥ 100 runs)
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [ ] 13. Property test P6: retry delay
  - In `src/domain/retry.test.ts`, assert the delay is monotonic in `attempt` and never exceeds 60 seconds (≥ 100 runs)
  - _Requirements: 7.1, 7.2, 7.3_

- [ ] 14. Property test P7: model-based
  - Create `src/test-utils/referenceModel.ts` with the reference status rules
  - In `src/domain/model.test.ts`, run random command sequences (create, send, receive, read, acknowledge) against the domain and the model and assert every message's status agrees after each command (≥ 100 runs)
  - _Requirements: 1.5, 2.1, 2.2, 2.3, 3.1, 4.1, 4.2_

- [ ] 15. Purity scan P8
  - In `src/domain/purity.test.ts`, read every non-test `.ts` file in `src/domain` and fail on any match of `Date.now`, `new Date(`, `Math.random`, `window`, `document`, `indexedDB`, `setTimeout` or `localStorage`
  - _Requirements: 8.1, 8.2_

- [ ] 16. Export index
  - Create `src/domain/index.ts` exporting the types, `createMessage`, `advanceStatus`, `receive`, `orderInbox`, `drainOrder` and `nextRetryAt`
  - _Requirements: 1, 2, 3, 4, 5, 6, 7, 8_
