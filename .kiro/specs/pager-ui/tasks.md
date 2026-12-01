# Implementation Plan: pager-ui

## Overview

Build the Pulse interface in `src/ui` in small steps. Each step builds on the one before and ends wired into the app. Only `src/ui`, `src/main.tsx`, `index.html`, `vite.config.ts` and `public/` change. Nothing in `src/domain`, `src/sync`, `src/transport` or `src/storage` is edited. The UI only imports from them.

Implementation language: TypeScript and React, strict mode, plain CSS.

## Tasks

- [x] 1. Clock module and app shell with routing
  - [x] 1.1 Create `src/ui/clock.ts`
    - Export `now()`, `newId()`, `formatTime(ms)` and `overrideClock({ now?, newId? })` that returns a restore function
    - `newId()` uses `crypto.randomUUID` when it exists and a `Math.random` fallback otherwise; this file is the only place in `src/ui` allowed to use `Date`, `Date.now` or `Math.random`
    - _Requirements: 8.1, 8.4, 8.5_

  - [x] 1.2 Create `src/ui/copy.ts` and `src/ui/route.ts`
    - `copy.ts`: `PHRASES`, `statusWord`, `priorityLabel`, `composeError`, `preview` (60 characters, then "…"), `waitingText`
    - `route.ts`: `Route`, `parseHash`, `routeToHash`, `useRoute` (unknown or empty hash becomes `#/inbox`; message id is encoded and decoded)
    - _Requirements: 7.1, 7.3, 13.4, 13.5, 15.3, 18.1, 18.2, 18.3, 18.5_

  - [x] 1.3 Create `src/ui/tabDb.ts`, `src/ui/store.ts` and `src/ui/useStore.ts`
    - `tabDb.ts`: a per-tab id in `sessionStorage` and `openTabDb(tabId)` that opens `pulse-<tabId>` with the `messages` and `settings` stores, typed with `PulseDatabase` from `src/storage/db.ts`
    - `store.ts`: `createStore(services)` with `start`, `finishFirstRun`, `send`, `markRead`, `acknowledge`, `setAirplane`, `openBanner`, `clearNotice`, `dispose`, `getSnapshot`, `subscribe`; `refresh()` saves with `saveState` when the Runner state changes and ignores a failed save; a 250 ms poll calls `refresh()`
    - `start()` loads with `loadState`, creates the Runner with `createRunner`, sets the transport from the saved online value and dispatches `WENT_ONLINE` when it is online
    - `useStore.ts`: `StoreContext` and a `useSnapshot` hook built on `useSyncExternalStore`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 11.1, 11.2, 11.3, 8.3_

  - [x] 1.4 Create the app shell in `src/ui/App.tsx` and plain CSS in `src/ui/styles`
    - `App` takes an optional `services` prop, builds the real `BroadcastTransport`, tab database and alerter when none is given, starts the Store and shows a loading line until `phase` is known
    - Choose a screen from `useRoute()` with placeholder screens that later tasks replace; update `src/main.tsx` and import the CSS
    - `tokens.css` holds the four seed colours, `--target: 44px` and the focus outline; `app.css` makes every `button`, `a`, `input`, `textarea` and `[role="switch"]` at least 44px by 44px and sets `:focus-visible`
    - Create `src/ui/testing.tsx` with a helper that renders `App` with fake-indexeddb, a fake link endpoint, a recording alerter and a controllable clock
    - _Requirements: 1.6, 5.1, 5.2, 5.4, 6.5, 8.3, 10.1, 18.1, 18.2, 18.3, 18.4_

  - [x] 1.5 Write component tests for the clock, routing and shell
    - `clock.test.ts`: `overrideClock` replaces `now()` and `newId()` and restores them; `formatTime` returns a time string
    - `route.test.ts`: every route parses and round-trips, unknown hashes go to the inbox, an id with `/` or `%` decodes
    - `shell.test.ts`: no file in `src/ui` other than `clock.ts` contains `Date.now`, `new Date(` or `Math.random`; `app.css` sets the 44px target and `:focus-visible`; `tokens.css` has the seed hex values
    - _Requirements: 5.1, 5.4, 6.5, 8.2, 8.5, 18.1, 18.2, 18.5_

- [x] 2. First run screen
  - [x] 2.1 Create `src/ui/components/FirstRun.tsx`
    - A form with a labelled name field, the lines "Pulse is not a replacement for emergency services." and "This demo link works between tabs on one device.", an error line with `role="alert"` and a "Continue" button
    - `store.finishFirstRun` trims the name, accepts 1 to 20 characters, says "Write a name first." or "Names can be up to 20 characters." otherwise, starts the Runner online and saves
    - `App` shows this screen only while `phase` is `"first-run"`, and goes to `#/inbox` after Continue
    - _Requirements: 11.5, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10_

  - [x] 2.2 Write component tests for first run
    - Continue saves the trimmed name, shows the inbox and does not show first run again after a reload; empty and 21 character names show their sentence and save nothing; both fixed lines are on the screen; the device is online afterwards
    - _Requirements: 12.1, 12.3, 12.4, 12.6, 12.7, 12.8, 12.9, 12.10, 10.2_

- [x] 3. Top strip and navigation
  - [x] 3.1 Create `src/ui/components/TopStrip.tsx` and `src/ui/components/Nav.tsx`
    - Top strip: device name, "ONLINE" or "OFFLINE", and "N waiting for signal" only when N is above 0, updating from the snapshot
    - Nav: a `<nav aria-label="Main">` with Inbox, Compose, Sent and Settings; `aria-current="page"` on the current item only, and the right item on a detail route; bottom bar below 900px and left bar from 900px up, in CSS
    - Mount both in the shell for every screen except first run
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 5.3_

  - [x] 3.2 Write component tests for the top strip and navigation
    - Strip shows the name, ONLINE or OFFLINE, and the waiting text only when the count is above 0; exactly one nav item has `aria-current="page"`; the detail route marks Inbox or Sent by where the message is; `app.css` switches the nav at `min-width: 900px`
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 2.3, 2.4, 2.5_

- [x] 4. Inbox screen
  - [x] 4.1 Create `src/ui/components/PriorityMarker.tsx` and `src/ui/screens/Inbox.tsx`
    - `PriorityMarker`: an `aria-hidden` SVG icon plus the word; emergency is a triangle with the alert colour, urgent is a diamond, routine is a small circle
    - `Inbox`: order with `orderInbox`, split into three groups, render EMERGENCY, URGENT and ROUTINE headings in that order, hide empty groups, show "No alerts yet." when empty
    - Each row is an `<li data-message-id>` with a link to `#/message/<id>`, showing sender, the first 60 characters of the body, the time from `formatTime`, and the status word from `statusWord`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_

  - [x] 4.2 Write component tests for the inbox
    - Grouping order, hidden empty groups, "No alerts yet.", the 60 character preview with "…", the link target, and emergency showing the icon, the word and the colour class
    - _Requirements: 3.1, 3.2, 3.3, 13.1, 13.2, 13.5, 13.6, 13.7_

- [x] 5. Compose screen
  - [x] 5.1 Create `src/ui/screens/Compose.tsx`
    - Labelled "To" field, labelled "Message" textarea, counter "N / 140" (trimmed length), a `radiogroup` of Routine, Urgent and Emergency buttons with exactly one selected (Routine at first), and a Send button
    - Ask `createMessage` whether the input would be rejected; disable Send and show "Write a message first." or "Messages can be up to 140 characters." (and "Write who it is for first." for an empty To)
    - `store.send` builds the message with `createMessage`, `newId()` and `now()`, dispatches `SEND_REQUESTED`, dispatches `TICK` when online, and returns "Saved. Sent when you are back online." when the message is still queued or "Sent." otherwise; the screen clears its fields and goes to `#/sent`
    - _Requirements: 7.1, 7.3, 7.6, 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.10, 14.11, 14.12, 14.13, 14.14, 14.15_

  - [x] 5.2 Write component tests for compose
    - Counter text; empty, whitespace-only and 141 character messages disable Send and show their sentence; empty To disables Send; exactly one priority is selected and a click moves the selection; offline send shows the saved text and online send shows "Sent."; both go to `#/sent`; a `SEND_REQUESTED` message has the trimmed body, the chosen priority and the id and time from the overridden clock
    - _Requirements: 14.3, 14.4, 14.5, 14.7, 14.8, 14.9, 14.10, 14.11, 14.12, 14.13, 14.14, 14.15_

- [x] 6. Sent screen
  - [x] 6.1 Create `src/ui/screens/Sent.tsx`
    - Merge `outbox` and `sent`, sort newest first, and show recipient, the first 60 characters, the time, the priority marker and a status line with `statusWord`
    - Show "N waiting for signal" at the top when N is above 0, "Nothing sent yet." when empty, and the Store notice until the user leaves the screen
    - Rows link to `#/message/<id>`
    - _Requirements: 7.5, 7.6, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.8_

  - [x] 6.2 Write component tests for sent
    - One row per status shows the right word; newest first; the waiting count; the empty text; the notice shows after a send and clears after leaving; "Delivered" never appears for a message that is only `"sent"`
    - _Requirements: 7.5, 7.6, 15.1, 15.3, 15.4, 15.5, 15.8_

- [x] 7. Message detail screen
  - [x] 7.1 Create `src/ui/screens/MessageDetail.tsx`
    - Find the message in `inbox`, `outbox` and `sent`; show sender, recipient, full body, priority marker, status word and the history with times
    - For an inbox message, call `store.markRead(id)` once per id when its status is `"delivered"` (guard with a `useRef`), and show a "Got it" button that calls `store.acknowledge(id)`; after acknowledgement show "You said: Got it" in place of the button
    - Show "We could not find that message." with a link to the inbox when the id is unknown; show no "Got it" button for outbox or sent messages
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 3.1, 3.2, 3.3_

  - [x] 7.2 Write component tests for the detail screen
    - Opening a delivered inbox message dispatches `USER_READ` once, also after a re-render; a read message does not dispatch it; "Got it" dispatches `USER_ACK` and is replaced; no button on an outbox message; the history lists each status word with a time; an unknown id shows the not-found text
    - _Requirements: 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9_

- [x] 8. Settings screen
  - [x] 8.1 Create `src/ui/components/Switch.tsx` and `src/ui/screens/Settings.tsx`
    - `Switch`: a button with `role="switch"`, `aria-checked` and a visible label
    - Airplane mode switch (on means offline) calls `store.setAirplane(on)`, which dispatches `WENT_OFFLINE` or `WENT_ONLINE`, calls `transport.setOnline` and saves; the switch always reflects the engine state
    - Show the device name and the note "This demo link works between tabs on one device. It is a simulation, not a real network."
    - _Requirements: 11.2, 11.3, 11.5, 17.1, 17.2, 17.3, 17.4, 17.5, 17.7, 17.8_

  - [x] 8.2 Write component tests for settings
    - Switching Airplane mode on dispatches `WENT_OFFLINE`, calls `setOnline(false)` and the strip shows OFFLINE; switching it off dispatches `WENT_ONLINE` and calls `setOnline(true)`; after a reload the switch and the strip match the saved setting; the switch has `role="switch"` and a name; the note is shown
    - _Requirements: 2.3, 10.3, 11.2, 17.1, 17.2, 17.3, 17.5, 17.7, 17.8_

- [x] 9. Emergency banner and sound
  - [x] 9.1 Create `src/ui/sound.ts` and `src/ui/components/EmergencyBanner.tsx`
    - `sound.ts`: `createAlerter`, `trackInteraction`, `getSoundPreference` and `setSoundPreference` (`sessionStorage` key `pulse.sound`, on by default); one short Web Audio beep only after interaction and with Sound on; `navigator.vibrate` when it exists; every call guarded so a missing API does not throw
    - `EmergencyBanner`: `role="alert"`, "EMERGENCY from <name>" and an "Open" button that calls `store.openBanner()` and goes to the message
    - The Store records the ids in the inbox at start, and on each change calls the alerter and sets the banner for each new emergency message only
    - Add the Sound switch to `Settings.tsx`
    - _Requirements: 3.1, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 17.6_

  - [x] 9.2 Write component tests for the banner and sound
    - A new emergency shows the banner text and Open; Open goes to `#/message/<id>` and hides the banner; no banner for messages already present at start; the beep is called once after interaction with Sound on, not before interaction, not with Sound off; `vibrate` is called when it exists and nothing breaks when it does not; Sound is on by default and the switch changes the preference
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

- [x] 10. PWA update prompt
  - [x] 10.1 Create `src/ui/pwa.ts` and `src/ui/components/UpdatePrompt.tsx`, and update the PWA config
    - `pwa.ts` wraps `registerSW` from `virtual:pwa-register` and exposes `registerUpdate(onNeedRefresh)`; `UpdatePrompt` shows "A new version is ready." and a "Reload" button that calls `updateSW(true)`, and shows nothing until `onNeedRefresh` fires
    - In `vite.config.ts` keep `registerType: "prompt"`, add a placeholder icon file under `public/` and list it in the manifest `icons`
    - Mount `UpdatePrompt` in the shell
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

  - [x] 10.2 Write component and config tests for the update prompt
    - With `pwa.ts` mocked: nothing is shown at first; after `onNeedRefresh` the text and the Reload button appear; Reload calls `updateSW(true)`; nothing reloads on its own; `vite.config.ts` contains `registerType: "prompt"` and the manifest lists an icon whose file exists
    - _Requirements: 9.1, 9.3, 9.4, 9.5, 9.6, 9.7_

- [x] 11. Contrast test
  - [x] 11.1 Create `src/ui/contrast.ts`
    - Export `SEED`, `PAIR_LIST` (lcd on night, muted on night, alert on night, night on alert, night on lcd), and `contrastRatio` using WCAG 2 relative luminance
    - Make sure every colour pair used in `app.css` is in `PAIR_LIST`
    - _Requirements: 6.1, 6.3, 6.4_

  - [x] 11.2 Write `src/ui/contrast.test.ts`
    - Every pair in `PAIR_LIST` has a ratio of at least 4.5; the approximate ratios from `design-pulse.md` hold; the list does not contain alert on lcd or muted on lcd; the hex values in `tokens.css` equal `SEED`
    - _Requirements: 6.1, 6.2, 6.3, 6.5_

- [x] 12. Property tests U1 and U2
  - [x] 12.1 Write property test U1 in `src/ui/screens/Inbox.property.test.tsx`
    - **Property 1 (U1): The inbox shows every message once, under the right heading, in order**
    - Use `arbMessages` made unique by id; compare the rendered headings and `[data-message-id]` rows with a model built from `orderInbox`
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.6**

  - [x] 12.2 Write property test U2 in `src/ui/copy.property.test.tsx`
    - **Property 2 (U2): The status word is always the right word for the status**
    - For any status, `statusWord` matches the table, and the word on an inbox row, a sent row and the detail screen equals `statusWord`
    - **Validates: Requirements 15.3, 7.5, 5.5**

- [x] 13. Two-device test
  - [x] 13.1 Write `src/ui/twoDevices.test.tsx`
    - Render Clinic and On-call as two apps, each with its own Store, its own fake-indexeddb database and one end of `createFakeLink`; advance fake timers and call `deliver()` between steps
    - Clinic goes offline, sends an emergency and a routine to On-call and shows "Waiting for signal" and "2 waiting for signal"; Clinic goes online; On-call's inbox shows EMERGENCY before ROUTINE and the emergency banner; Clinic shows "Delivered" for both; On-call opens the emergency and presses "Got it"; Clinic shows "Got it" for the emergency and "Delivered" for the routine
    - _Requirements: 2.4, 4.1, 7.5, 7.6, 11.1, 11.2, 11.3, 11.4, 13.1, 15.7_

- [ ] 14. Final checkpoint - ensure all tests pass
  - Run `npm run typecheck`, `npm test` and `npm run build`, and confirm `src/domain`, `src/sync`, `src/transport` and `src/storage` have no changes
  - _Requirements: 8.2, 10.8_

## Notes

- Tasks run in the order the brief gives. Each task builds on the one before it, so every wave holds one task.
- Test tasks are required, not optional, because the brief lists them as deliverables.
- Nothing in `src/domain`, `src/sync`, `src/transport` or `src/storage` is edited. The UI imports from them and nothing else.
- Each tab opens its own database (`pulse-<tabId>`) because `openPulseDb()` always opens `"pulse"`, which two tabs would share. See "Design decisions" in `design.md`.
- Property tests validate the properties in `design.md`. Component tests cover each screen's main behaviour. The contrast test and the two-device test are separate files.

## Task Dependency Graph
```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["2.1"] },
    { "id": 6, "tasks": ["2.2"] },
    { "id": 7, "tasks": ["3.1"] },
    { "id": 8, "tasks": ["3.2"] },
    { "id": 9, "tasks": ["4.1"] },
    { "id": 10, "tasks": ["4.2"] },
    { "id": 11, "tasks": ["5.1"] },
    { "id": 12, "tasks": ["5.2"] },
    { "id": 13, "tasks": ["6.1"] },
    { "id": 14, "tasks": ["6.2"] },
    { "id": 15, "tasks": ["7.1"] },
    { "id": 16, "tasks": ["7.2"] },
    { "id": 17, "tasks": ["8.1"] },
    { "id": 18, "tasks": ["8.2"] },
    { "id": 19, "tasks": ["9.1"] },
    { "id": 20, "tasks": ["9.2"] },
    { "id": 21, "tasks": ["10.1"] },
    { "id": 22, "tasks": ["10.2"] },
    { "id": 23, "tasks": ["11.1"] },
    { "id": 24, "tasks": ["11.2"] },
    { "id": 25, "tasks": ["12.1"] },
    { "id": 26, "tasks": ["12.2"] },
    { "id": 27, "tasks": ["13.1"] },
    { "id": 28, "tasks": ["14"] }
  ]
}
```

