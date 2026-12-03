# Implementation Plan: escalation

## Overview

Build the pure rules first, test them, then add the UI in small steps: inbox, re-alerts, sent screen, settings, UI tests, README. Each task ends with `npm run typecheck` and `npm test` passing.

New files are listed in `design.md`. Edits to existing files are small and listed here so none is a surprise:

- `src/storage/db.ts`: one new member in the `SettingRecord` type (task 11). Type only.
- `src/ui/copy.ts`: new `PHRASES` keys (task 8).
- `src/ui/App.tsx`: mount the provider and the re-alert banner (tasks 8 and 9).
- `src/ui/screens/Inbox.tsx`, `Sent.tsx`, `Settings.tsx` (tasks 8, 10 and 11).
- `src/ui/styles/app.css`: new rules only (tasks 8 and 9). It has uncommitted changes, so read it first and do not touch existing rules.
- `README.md` (task 13).

Not edited: `createMessage`, `advanceStatus`, `receive`, `orderInbox`, `drainOrder`, `nextRetryAt`, `src/domain/index.ts`, `src/sync`, `src/transport`, `src/ui/store.ts`, `src/ui/clock.ts`, `src/ui/sound.ts`. Task 13 ends with a check that `git status` shows none of these changed.

Implementation language: TypeScript, strict mode. No keys or secrets in any file. New UI code reads time only from `src/ui/clock.ts`. No task is started until the user asks.

## Tasks

- [x] 1. Constants and `deliveredAt` in `src/domain/escalation.ts`
  - [x] 1.1 Create the module with the constants and `deliveredAt`
    - Export `ESCALATION_MS = 120000`, `DEMO_ESCALATION_MS = 10000`, `MAX_RE_ALERTS = 5`
    - `deliveredAt(message)` returns the largest `at` among `"delivered"` history entries, or `null`
    - Import only the `Message` type from `./types`; no clock, randomness, DOM, storage or timers
    - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [x] 1.2 Write example tests in `src/domain/escalation.test.ts`
    - No `delivered` entry; one entry; two entries (the later wins); entries of other statuses are ignored
    - _Requirements: 1.2, 1.3_

- [x] 2. `isOverdue`
  - [x] 2.1 Add `isOverdue(message, now, timeoutMs)`
    - True only when the priority is `"emergency"`, the status is `"delivered"` or `"read"`, `deliveredAt` is not `null` and `now - deliveredAt >= timeoutMs`; otherwise false
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2_
  - [x] 2.2 Add example tests
    - Exact boundary and one below it; `read` is overdue; `sent`, `queued` and `acknowledged` are not; routine and urgent are not; a damaged history with no `delivered` entry is not
    - _Requirements: 2.2, 2.3, 2.4, 2.5_

- [x] 3. `nextReAlertAt`
  - [x] 3.1 Add `nextReAlertAt(message, alertsShown, timeoutMs)`
    - Order of checks: `alertsShown >= MAX_RE_ALERTS` gives `null`; not an emergency or status `"acknowledged"` gives `null`; `deliveredAt` `null` gives `null`; otherwise `deliveredAt + timeoutMs * (max(alertsShown, 0) + 1)`; below 0 and `NaN` count as 0, a fraction is rounded down
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_
  - [x] 3.2 Add example tests
    - `alertsShown` of 0, 4, 5, 6, -1, `NaN`, 1.5 and `Infinity`; routine message; acknowledged message; message with no `delivered` entry
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

- [x] 4. `pinOverdue`
  - [x] 4.1 Add `pinOverdue(ordered, now, timeoutMs)`
    - One pass into an overdue array and an other array; return a new array with the first followed by the second; do not change the input
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  - [x] 4.2 Add example tests
    - Empty list; no overdue message (same order); all overdue (same order); mixed list; the input array is not changed
    - _Requirements: 5.2, 5.3, 5.4, 5.5_

- [x] 5. Property tests X1 to X4
  - [x] 5.1 Create `src/test-utils/escalationArbitraries.ts`
    - `arbHistory`, `arbEmergencyDelivered(d)`, `arbMessageWithPriority(p)`, `arbAnyMessage`; times are integers 0 to 1e12 and timeouts integers 1 to 1e7
    - _Requirements: 2.2, 2.4, 2.5, 3.1_
  - [x] 5.2 Write X1 to X4 in `src/domain/escalation.property.test.ts`
    - X1 only emergencies, X2 acknowledged is never overdue, X3 boundary, X4 monotonic; each runs the global 100 runs
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 3.1, 3.2_

- [x] 6. Property tests X5 and X6
  - [x] 6.1 Write X5 (re-alert schedule) in `src/domain/escalation.property.test.ts`
    - Strictly increasing, spaced exactly `timeoutMs`, `null` from `MAX_RE_ALERTS` on, `null` after acknowledgement, below 0 equals 0
    - _Requirements: 4.2, 4.3, 4.5, 4.7_
  - [x] 6.2 Write X6 (pinning) in the same file
    - Output is a permutation of the input, every overdue message comes first, the order inside both groups is unchanged, the input is not changed
    - _Requirements: 5.2, 5.3, 5.4, 5.5_

- [x] 7. Purity scan check (X7)
  - [x] 7.1 Write `src/domain/escalation.purity.test.ts`
    - Read `src/domain` the same way `purity.test.ts` does; assert `escalation.ts` is in the list; assert `findForbiddenReferences` on its source is empty; assert it imports nothing from `storage`, `transport` or `ui`
    - Run the existing `purity.test.ts` unchanged and confirm it now includes `escalation.ts` in its output
    - _Requirements: 1.1, 2.1 (module purity, scope item 1)_

- [x] 8. Inbox label and pinning
  - [x] 8.1 Add the provider and the clock tick in `src/ui/escalation.tsx`
    - `EscalationProvider` (props `db`, `alerter`) and `useEscalation()` returning `now`, `timeoutMs`, `fast`, `setFast`, `reAlert`, `dismissReAlert`
    - `now` comes from `clock.now()`; a 5000 ms interval runs only while `document.visibilityState` is `"visible"`; on `hidden` it stops; on `visible` it reads the clock at once
    - For this task `fast` is always false (timeout is `ESCALATION_MS`); `setFast`, saving and the re-alert fields are filled in by tasks 9 and 11
    - Mount it in `App.tsx` inside `StoreContext.Provider`; keep `db` and `alerter` from `resolved` in state
    - _Requirements: 9.1, 9.2, 9.3, 9.4_
  - [x] 8.2 Add `NotAcknowledged`, copy and CSS
    - `src/ui/components/NotAcknowledged.tsx`: icon (not the triangle) plus the text "NOT ACKNOWLEDGED"
    - `PHRASES`: add `notAcknowledged`, `noAnswer`, `fastLabel`, `demoNote`, and `stillWaiting(name)`
    - `app.css`: add `.not-ack` and `.inbox__row--overdue` using `alert` on `night`; no animation; do not edit existing rules
    - Confirm the pairs used are already in `PAIR_LIST`
    - _Requirements: 6.2, 6.3, 6.4, 11.2, 11.4, 12.1, 12.2_
  - [x] 8.3 Change `Inbox.tsx`
    - `pinOverdue(orderInbox(...).value, now, timeoutMs)`; keep the group rendering; an overdue row gets the class and a header with `PriorityMarker` for emergency followed by `NotAcknowledged`
    - Run the existing Inbox tests; if one fails because a fixture is now overdue, fix the fixture's clock, not the rule
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 5.2_

- [x] 9. Re-alert banner and sound
  - [x] 9.1 Create `src/ui/reAlerts.ts`
    - `evaluateReAlerts(inbox, now, timeoutMs, shown)`: for each overdue message whose `nextReAlertAt(message, shown, timeoutMs)` is not `null` and not after `now`, return it; then raise `shown` by at least 1 and past every slot that is already in the past
    - _Requirements: 7.1, 7.3, 7.4, 7.5, 7.6, 7.7_
  - [x] 9.2 Write `src/ui/reAlerts.test.ts`
    - Fires once at the first slot, not before; a long gap fires once and then waits for the next future slot; stops after 5; nothing after acknowledgement; ignores routine and urgent messages
    - _Requirements: 7.1, 7.3, 7.5, 7.6, 7.7_
  - [x] 9.3 Wire the provider
    - Effect on `now`, `timeoutMs` and the inbox: call `evaluateReAlerts`, then `alerter.notify(message)` inside `try/catch` for each result, and set `reAlert`; keep the `shown` map in a `useRef` (memory only, never saved); a second effect clears `reAlert` when its message is no longer overdue
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 9.4 Create `src/ui/components/ReAlertBanner.tsx` and its CSS
    - Text "Still waiting: EMERGENCY from <name>", the triangle icon, an Open button (44 px target, visible focus); renders only when the store banner is empty; `key={count}` and `role="alert"`
    - `app.css`: `.emergency-banner--reminder` with `animation: banner-flash 2s linear forwards;` only (no slide, no endless pulse); add it before the reduced-motion block and confirm the block's `animation: none` covers it
    - Mount it in `App.tsx` next to `EmergencyBanner`
    - _Requirements: 7.1, 7.2, 11.1, 11.3, 11.4, 12.1, 12.2_

- [x] 10. Sent-screen text
  - [x] 10.1 Change `Sent.tsx`
    - Status text is `PHRASES.noAnswer` when `isOverdue(m, now, timeoutMs)`, otherwise `statusWord(m.status)`; an acknowledged message shows "Got it" through the existing `statusWord`
    - The text is plain text in the existing status span
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

- [x] 11. Settings switch and persistence
  - [x] 11.1 Add the setting to storage
    - `src/storage/db.ts`: add `| { readonly name: "fastEscalation"; readonly value: boolean }` to `SettingRecord` (type only; confirm with the user first if they do not accept this line)
    - Create `src/storage/escalationSettings.ts` with `loadFastEscalation` (any error or missing record gives false) and `saveFastEscalation`
    - Add `src/storage/escalationSettings.test.ts` with `fake-indexeddb`: default false; round trip true and false; an unreadable record gives false; `loadState` still works with the new record present
    - _Requirements: 10.4, 10.5, 10.6_
  - [x] 11.2 Finish the provider and the Settings screen
    - Provider: load on mount; `timeoutMs` is `DEMO_ESCALATION_MS` when `fast` else `ESCALATION_MS`; `setFast` updates state, reads the clock, saves, and keeps the choice for the session if the save fails
    - `Settings.tsx`: `<Switch label="Fast escalation (demo)" …/>`; while on, the text "Demo mode: alerts escalate after 10 seconds." (built from `DEMO_ESCALATION_MS / 1000`)
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 12.1_

- [x] 12. UI tests
  - [x] 12.1 Write `src/ui/escalation.test.tsx`
    - Use `renderApp` with two devices as in `twoDevices.test.tsx`, the test clock, and `vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })`
    - Label: absent one millisecond before the timeout, present with "EMERGENCY" after the tick, never on a non-emergency, removed after "Got it", overdue row listed first
    - Re-alert: banner text at the first slot with one `notify`; Open clears it; it returns at the next slot; stops after "Got it"; no sixth alert; no beep when Sound is off or the user has not interacted (with `createAlerter` and injected `isSoundOn` and `hasInteracted`)
    - Sent: "Delivered", then "No answer yet", then "Got it"; routine never shows "No answer yet"
    - Visibility: no re-evaluation while hidden; immediate re-evaluation on visible
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6, 7.1, 7.2, 7.3, 7.5, 7.7, 8.1, 8.2, 8.3, 9.2, 9.3, 9.4_
  - [x] 12.2 Write the demo-switch tests in `src/ui/screens/Settings.test.tsx` additions or a new `src/ui/escalationSettings.test.tsx`
    - Switch off: nothing at 10 seconds, label at 2 minutes; switch on: label at 10 seconds and the demo text visible; after unmount and `renderApp` again with the same `tabId`, the switch is on and the record is saved; turning it off again restores the 2-minute timeout
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_
  - [x] 12.3 Write the CSS and copy checks in `src/ui/escalationStyles.test.ts`
    - Read `app.css`: any `animation` declared for `.emergency-banner--reminder` or `.not-ack` is turned off in the `prefers-reduced-motion: reduce` block; the reminder uses no `banner-slide` and no infinite animation
    - Check the new strings against the "Words to avoid" table and that none claims the alert was seen or replaces emergency services
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 12.1, 12.2_

- [x] 13. README section
  - [x] 13.1 Add an "Escalation" section to `README.md`
    - Short and plain: an emergency that is delivered but not acknowledged within 2 minutes is marked NOT ACKNOWLEDGED, pinned to the top, and re-alerted every 2 minutes up to 5 times; the sender sees "No answer yet"; the switch "Fast escalation (demo)" in Settings makes it 10 seconds and must be turned on in each tab; re-alert counts are kept for the page session only; Pulse is not a replacement for emergency services
    - _Requirements: 12.1, 12.2, 12.3_
  - [x] 13.2 Final check
    - Run `npm run typecheck`, `npm test` and `npm run build`; run `git status` and confirm no change in `src/domain` except the new `escalation*` files, and none in `src/sync`, `src/transport`, `src/ui/store.ts`, `src/ui/clock.ts`, `src/ui/sound.ts` or the functions in `src/storage`
    - _Requirements: 1.1 to 12.3 (whole feature)_
