# Implementation plan: message-rules

- [x] 1. Define domain types
  - Create `src/domain/types.ts` with `Priority`, `Status`, `HistoryEntry`, `Message`, `ErrorCode`, `Result<T>`, `ReceiveResult`, `CreateMessageInput`
  - Add `ok` and `err` helpers, `PRIORITY_RANK` and `STATUS_ORDER`
  - _Requirements: 1, 2, 3, 4, 5, 6, 7_

- [x] 2. Implement createMessage
  - Create `src/domain/createMessage.ts`
  - Check `BAD_PRIORITY` first, then trim the body and check `EMPTY_BODY`, then `BODY_TOO_LONG` (> 140), returning the first failing error
  - On success return the given `id`, `from`, `to` and `priority`, the trimmed body, `createdAt: now`, status `"queued"` and one history entry at `now`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 3. Implement advanceStatus
  - Create `src/domain/advanceStatus.ts`
  - Allow only the next status in `STATUS_ORDER`, plus delivered → acknowledged, which appends `"read"` then `"acknowledged"`
  - Return `BAD_TRANSITION` for backward, repeated or other skipped transitions, including acknowledging before delivery; never mutate the input
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1_

- [x] 4. Implement receive
  - Create `src/domain/receive.ts`
  - Return `ok({ inbox, duplicate: true })` with the unchanged inbox when the id is already present
  - Otherwise return `ok({ inbox, duplicate: false })` with the message appended, status `"delivered"` and a `"delivered"` history entry at `now`
  - Never return an error for a repeated message
  - _Requirements: 4.1, 4.2, 4.3_

- [x] 5. Implement orderInbox
  - Create `src/domain/ordering.ts` with `orderInbox`
  - Sort a copy by priority rank, then newest `createdAt` first, then id ascending
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 6. Implement drainOrder
  - Add `drainOrder` to `src/domain/ordering.ts`
  - Sort a copy by priority rank, then oldest `createdAt` first, then id ascending
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 7. Implement nextRetryAt
  - Create `src/domain/retry.ts` with `RETRY_SCHEDULE_MS = [1000, 2000, 4000, 8000, 16000, 32000, 60000]`
  - Attempts 0 to 6 map to 1, 2, 4, 8, 16, 32 and 60 seconds; attempts of 6 or higher give 60 seconds; negative attempts are treated as 0
  - Return `now + delay`
  - _Requirements: 7.1, 7.2, 7.3_

- [x] 8. Property test P1: body rule
  - Add `arbBody` and `arbPriority` to `src/test-utils/arbitraries.ts`
  - In `src/domain/createMessage.test.ts`, using a valid priority, assert rejection of strings that are empty after trimming or longer than 140, and acceptance with trimmed storage otherwise (≥ 100 runs)
  - P1b error order: in the same file, for any input with more than one validation failure, assert the error is the first failing one in the order `BAD_PRIORITY`, `EMPTY_BODY`, `BODY_TOO_LONG` (≥ 100 runs)
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6_

- [x] 9. Property test P2: forward-only
  - Add `arbStatus` and `arbMessage` to `src/test-utils/arbitraries.ts`
  - In `src/domain/advanceStatus.test.ts`, apply random sequences of `advanceStatus` calls and assert the status index never decreases and failed calls leave the message unchanged (≥ 100 runs)
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1_

- [x] 10. Property test P3: idempotent receive
  - In `src/domain/receive.test.ts`, assert that receiving the same message N times gives an inbox equal to receiving it once, every call returns `ok: true`, and only the first has `duplicate: false` (≥ 100 runs)
  - _Requirements: 4.1, 4.2, 4.3_

- [x] 11. Property test P4: inbox order
  - Add `arbMessages` (unique ids, repeated `createdAt` values) to `src/test-utils/arbitraries.ts`
  - In `src/domain/ordering.test.ts`, assert `orderInbox` output is sorted by rank, then newest first, then id, and is a permutation of the input (≥ 100 runs)
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 12. Property test P5: drain order
  - In `src/domain/ordering.test.ts`, assert `drainOrder` output is sorted by rank, then oldest first, then id, and is a permutation of the input (≥ 100 runs)
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 13. Property test P6: retry delay
  - In `src/domain/retry.test.ts`, assert the delay is monotonic in `attempt` and never exceeds 60 seconds (≥ 100 runs)
  - _Requirements: 7.1, 7.2, 7.3_

- [x] 14. Property test P7: model-based
  - Create `src/test-utils/referenceModel.ts` with the reference status rules
  - In `src/domain/model.test.ts`, run random command sequences (create, send, receive, read, acknowledge) against the domain and the model and assert every message's status agrees after each command (≥ 100 runs)
  - _Requirements: 1.5, 2.1, 2.2, 2.3, 3.1, 4.1, 4.2, 4.3_

- [x] 15. Purity scan P8
  - Create `src/test-utils/purityScan.ts` with `stripCommentsAndStrings` and `findForbiddenReferences`: remove comments and string literals first, then match the forbidden names as whole words
  - In `src/domain/purityScan.test.ts`, test the scanner with three cases: `documentId` passes, a comment mentioning `document` passes, and `document.body` and `Date.now()` fail
  - In `src/domain/purity.test.ts`, run the scanner on every non-test `.ts` file in `src/domain` and fail on any reference to `Date.now`, `new Date(`, `Math.random`, `window`, `document`, `indexedDB`, `localStorage`, `setTimeout` or `setInterval`
  - In the same test, fail on any import that resolves to `src/storage`, `src/transport` or `src/ui`, reading specifiers from the original text
  - _Requirements: 8.1, 8.2, 8.3_

- [x] 16. Export index
  - Create `src/domain/index.ts` exporting the types, `createMessage`, `advanceStatus`, `receive`, `orderInbox`, `drainOrder` and `nextRetryAt`
  - _Requirements: 1, 2, 3, 4, 5, 6, 7, 8_
