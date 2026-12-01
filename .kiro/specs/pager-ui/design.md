# Design Document

## Feature: pager-ui

## Overview

pager-ui is the React layer in `src/ui`. It adds no rules. Message rules live in `src/domain`, delivery rules in `src/sync`, the link in `src/transport` and saving in `src/storage`. The UI imports from them and nothing else changes.

The UI is built from five parts:

- A **Store** (`src/ui/store.ts`) that owns the Transport, the Runner and the database. It is plain TypeScript with `subscribe` and `getSnapshot`, so React reads it with `useSyncExternalStore` and tests can build one without React.
- **Screens** (one file each) that read the snapshot and call Store actions.
- **Shared pieces**: top strip, navigation, priority marker, emergency banner and update prompt.
- **Copy and rules helpers** (`copy.ts`, `contrast.ts`, `route.ts`) that are pure and easy to test.
- **Clock module** (`clock.ts`), the only place that reads time or makes random ids.

Out of scope: any change to `src/domain`, `src/sync`, `src/transport` or `src/storage`; real networking; accounts; push notifications.

## Design decisions

**Each tab needs its own database.** `openPulseDb()` always opens the database named `"pulse"`, and tabs of one browser share it. Two tabs would overwrite each other's device name, Airplane mode and messages, and a reload would load the other tab's data. `src/storage` cannot change, so `src/ui/tabDb.ts` opens its own database named `pulse-<tabId>` with the same two object stores (`messages` keyed by `id`, `settings` keyed by `name`) and the `PulseDatabase` type exported from `src/storage/db.ts`. `saveState` and `loadState` already take the database as an argument, so they are reused unchanged. The `tabId` is made once with `newId()` and kept in `sessionStorage`, which is per tab and survives a reload. A tab that is closed and opened again gets a new `tabId` and starts at first run. If the team later wants `openPulseDb(name)` in `src/storage`, `tabDb.ts` becomes one line.

**The Store saves on every change, not only on `persist` effects.** The engine returns a `persist` effect for some events but not all. Receiving a message returns only a `transmit`, and `WENT_OFFLINE` returns no effects, yet both change what must survive a reload. The Runner also has no change callback for its own `TICK` and received-envelope events. So the Store keeps the last state it saw and calls `refresh()` after every dispatch it makes, from `onPersist`, and on a short interval (250 ms). `refresh()` reads `runner.getState()`. If the reference differs and the serialised form differs, the Store saves it with `saveState` and tells subscribers. The interval is a poll, not a clock read.

**`SEND_REQUESTED` is followed by an immediate `TICK`.** The engine only transmits on `TICK`. When the device is online, the Store dispatches `TICK` straight after `SEND_REQUESTED`, so the message leaves at once and the confirmation can be true. The compose screen reads the message's status afterwards. A status of `"queued"` shows "Saved. Sent when you are back online." and any later status shows "Sent." This matches the brief (offline shows the saved text, online shows "Sent.") and never says "Sent." for a message that is still waiting. If the link fails while online, the message stays `"queued"` and the saved text is shown.

**First run starts online.** `loadState` returns `online: false` and `device: ""` when nothing is saved. When the user presses Continue, the Store builds a fresh state with the trimmed name, creates the Runner, dispatches `WENT_ONLINE` and saves. Airplane mode is off at first.

**To is checked by the UI.** `createMessage` does not look at `to`, so an empty To would create a message that can never be delivered. The Send button is also disabled for an empty trimmed To, with "Write who it is for first." This is stricter than the brief and is the only extra rule in the compose screen.

**The sound setting is kept in `sessionStorage`.** The `settings` store holds only `device` and `online`, and `src/storage` cannot change. The Sound switch is saved in `sessionStorage` under `pulse.sound`, which is also per tab. Sound is on when nothing is saved.

**The top strip says ONLINE and OFFLINE as the brief asks.** `plain-language.md` prefers "Waiting for signal" to "no connectivity" and bans "offline mode". The words ONLINE and OFFLINE in the strip are not on the banned list, so they stay. The waiting count beside them uses the fixed phrase.

**Status words are one function.** `statusWord(status)` in `copy.ts` is the only place that maps a status to a word. Inbox rows, sent rows, detail and history all call it. Property 2 (U2) tests it.

**Time display uses the Clock module.** `formatTime(ms)` lives in `clock.ts` so no other file needs `Date`.

## Architecture

```
src/ui
  clock.ts            now(), newId(), formatTime(ms), overrideClock(...)
  copy.ts             statusWord, priorityLabel, fixed phrases, compose error text
  contrast.ts         PAIR_LIST, contrastRatio, SEED colours
  route.ts            parseHash, routeToHash, useRoute
  tabDb.ts            tab id, openTabDb
  store.ts            createStore(services), Store, Snapshot
  useStore.ts         useSyncExternalStore wrapper and StoreContext
  sound.ts            createAlerter, interaction tracking, sound preference
  pwa.ts              registerUpdate(onNeedRefresh) wrapper over virtual:pwa-register
  App.tsx             loads the Store, picks first run or shell
  components/
    FirstRun.tsx  TopStrip.tsx  Nav.tsx  PriorityMarker.tsx
    EmergencyBanner.tsx  UpdatePrompt.tsx  Switch.tsx
  screens/
    Inbox.tsx  Compose.tsx  Sent.tsx  MessageDetail.tsx  Settings.tsx
  styles/
    tokens.css   app.css
```

```mermaid
flowchart LR
  Screens -->|actions| Store
  Store -->|dispatch| Runner
  Runner -->|send / onReceive| Transport[BroadcastTransport]
  Runner -->|onPersist| Store
  Store -->|saveState / loadState| TabDb[(pulse-tabId)]
  Store -->|snapshot| Screens
  Store -->|new emergency| Alerter[sound.ts]
  Clock[clock.ts] -->|now, newId| Store
  Clock -->|formatTime| Screens
```

`App` accepts an optional `services` prop (`transport`, `db`, `alerter`, `tickMs`). In the browser `main.tsx` passes nothing and `App` builds the real ones. Tests pass fakes, which is how the two-device test renders two apps on one fake link.

## Components and Interfaces

### `src/ui/clock.ts`

```ts
export function now(): number;          // the only Date.now in src/ui
export function newId(): string;        // crypto.randomUUID if present, else a Math.random fallback
export function formatTime(ms: number): string;  // "14:05", via Intl.DateTimeFormat
export function overrideClock(o: { now?: () => number; newId?: () => string }): () => void; // returns a restore function
```

### `src/ui/copy.ts`

```ts
export const PHRASES = {
  waiting: "Waiting for signal",
  sentWhenBack: "Sent when you are back online",
  tooLong: "Messages can be up to 140 characters.",
  empty: "Write a message first.",
  noRecipient: "Write who it is for first.",
  noName: "Write a name first.",
  nameTooLong: "Names can be up to 20 characters.",
  noAlerts: "No alerts yet.",
  nothingSent: "Nothing sent yet.",
  savedOffline: "Saved. Sent when you are back online.",
  sentNow: "Sent.",
  notFound: "We could not find that message.",
  notReplacement: "Pulse is not a replacement for emergency services.",
  demoLink: "This demo link works between tabs on one device.",
  updateReady: "A new version is ready.",
} as const;

export function statusWord(status: Status): string;           // queued->"Waiting for signal" ... acknowledged->"Got it"
export function priorityLabel(p: Priority): "EMERGENCY" | "URGENT" | "ROUTINE";
export function composeError(code: ErrorCode | "NO_RECIPIENT"): string;
export function preview(body: string): string;                // first 60 characters, "…" if cut
export function waitingText(n: number): string;               // `${n} waiting for signal`
```

`composeError` maps `EMPTY_BODY` to "Write a message first.", `BODY_TOO_LONG` to "Messages can be up to 140 characters.", `NO_RECIPIENT` to "Write who it is for first.", and any other code to a plain sentence ("Something went wrong with that message. Try again."). It never returns a code name.

### `src/ui/contrast.ts`

```ts
export const SEED = { night: "#0d1210", lcd: "#b6f2a0", alert: "#ff5a4f", muted: "#8aa293" } as const;
export interface Pair { readonly text: keyof typeof SEED; readonly background: keyof typeof SEED; readonly use: string }
export const PAIR_LIST: readonly Pair[];
export function contrastRatio(foreground: string, background: string): number;  // WCAG 2 relative luminance
```

`PAIR_LIST` holds: lcd on night (main text), muted on night (secondary text), alert on night (emergency text), night on alert (text inside an emergency button or banner), night on lcd (text on LCD panels and selected buttons). It does not hold alert on lcd or muted on lcd. A colour pair is added to the list before the CSS uses it.

### `src/ui/route.ts`

```ts
export type Route =
  | { name: "inbox" } | { name: "compose" } | { name: "sent" } | { name: "settings" }
  | { name: "message"; id: string };
export function parseHash(hash: string): Route;      // unknown or empty -> { name: "inbox" }
export function routeToHash(route: Route): string;   // encodes the id with encodeURIComponent
export function useRoute(): Route;                    // listens to hashchange; replaces an unknown hash with #/inbox
```

### `src/ui/store.ts`

```ts
export interface Services {
  transport: Transport;
  db: PulseDatabase;
  alerter: Alerter;
  tickMs?: number;
}

export interface Snapshot {
  phase: "loading" | "first-run" | "ready";
  state: State | null;                 // the engine state, null until loaded
  banner: { id: string; from: string } | null;
  notice: string | null;               // confirmation shown on the sent screen
}

export interface Store {
  getSnapshot(): Snapshot;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;                              // loadState, pick phase, start runner if a name exists
  finishFirstRun(name: string): { ok: true } | { ok: false; message: string };
  send(input: { to: string; body: string; priority: Priority }):
    | { ok: true; id: string; notice: string }
    | { ok: false; message: string };
  markRead(id: string): void;                          // dispatches USER_READ when the message is delivered
  acknowledge(id: string): void;                       // dispatches USER_ACK
  setAirplane(on: boolean): void;                      // WENT_OFFLINE or WENT_ONLINE, transport.setOnline, save
  openBanner(): string | null;                         // returns the id to open and hides the banner
  clearNotice(): void;
  dispose(): void;                                     // stops the runner and the poll
}
export function createStore(services: Services): Store;
```

How the Store behaves:

- `start()` calls `loadState(db)`. If `device` is empty it sets phase `"first-run"`. Otherwise it creates the Runner with `createRunner(transport, state, { onPersist: refresh, now, tickMs })`, calls `transport.setOnline(state.online)`, and dispatches `WENT_ONLINE` when `state.online` is true (which also sends a HELLO). It records the ids already in the inbox as seen, so old emergencies do not alert again.
- `finishFirstRun(name)` trims, checks 1 to 20 characters, builds `{ device, online: false, outbox: [], sent: [], inbox: [], attempts: {}, nextAt: {} }`, creates the Runner, dispatches `WENT_ONLINE`, saves, and sets phase `"ready"`.
- `send` trims `to`, calls `createMessage({ from: state.device, to, body, priority }, newId(), now())`, and on `ok` dispatches `SEND_REQUESTED`. When the state is online it then dispatches `TICK`. It reads the message's status from the Runner state to choose the notice, and stores the notice in the snapshot.
- `setAirplane(on)` dispatches `WENT_OFFLINE` or `{ type: "WENT_ONLINE", now: now() }`. The Runner already calls `transport.setOnline`; the Store calls it too, so the transport matches even if the Runner is later replaced. It then calls `refresh()`, which saves.
- `refresh()` compares the Runner state with the last one seen. On a real change it calls `saveState(db, state)` inside a try and ignores a failure (the in-memory state keeps working), looks for new inbox messages with priority `"emergency"` and, for each, sets the banner and calls `alerter.notify(message)`, then tells subscribers.
- A poll started with `setInterval(refresh, 250)` runs only while the Runner exists. `dispose()` clears it and calls `runner.stop()`.

### `src/ui/sound.ts`

```ts
export interface Alerter { notify(message: Message): void }
export function createAlerter(deps?: {
  isSoundOn?: () => boolean;
  hasInteracted?: () => boolean;
  beep?: () => void;                 // default: one 0.2 s tone with the Web Audio API, guarded
  vibrate?: (pattern: number[]) => void;
}): Alerter;
export function trackInteraction(target?: Window): () => void;  // sets a flag on first pointerdown, keydown or touchstart
export function getSoundPreference(): boolean;                   // sessionStorage "pulse.sound", default true
export function setSoundPreference(on: boolean): void;
```

`notify` vibrates when `navigator.vibrate` is a function and beeps when `hasInteracted()` and `isSoundOn()` are both true. Each call is inside a try, so a missing API never throws. The Sound switch on the settings screen calls `setSoundPreference`.

### `src/ui/pwa.ts`

```ts
export function registerUpdate(onNeedRefresh: () => void): (reload?: boolean) => Promise<void>;
```

It calls `registerSW({ onNeedRefresh })` from `virtual:pwa-register` and returns `updateSW`. `UpdatePrompt` shows "A new version is ready." and a "Reload" button that calls `updateSW(true)`. Tests mock this module. The prompt never reloads by itself.

### Screens

- **FirstRun**: a `<form>` with a labelled name field, the two fixed lines, an error line (`role="alert"`) and a Continue button. On success the Store sets phase `"ready"` and the hash becomes `#/inbox`.
- **Inbox**: calls `orderInbox(state.inbox)`, splits the result into three groups with `filter` (this keeps the order), and renders a section with a heading for each non-empty group. Rows are `<li data-message-id>` containing a link to `#/message/<id>`. An empty inbox renders "No alerts yet."
- **Compose**: local React state for `to`, `body` and `priority`. It calls `createMessage` with a fixed id and time (`"preview"`, `0`) only to ask "would this be rejected", and reads `result.error`. The real call is in `store.send`. The priority buttons are a `role="radiogroup"` of three `role="radio"` buttons with `aria-checked`.
- **Sent**: merges `outbox` and `sent`, sorts by `createdAt` descending then `id`, and renders rows with the status line. The top line shows the waiting count and the notice.
- **MessageDetail**: finds the message in the three lists. For an inbox message it runs an effect that calls `store.markRead(id)` once per id (a `useRef` set guards a second call), and shows the "Got it" button until the status is `"acknowledged"`.
- **Settings**: Airplane mode and Sound are `Switch` components (`role="switch"`, `aria-checked`, a visible label), plus the device name and the simulation note.

### Shared components

- **TopStrip**: device name, "ONLINE" or "OFFLINE", and the waiting text. The strip is a `role="status"` region.
- **Nav**: a `<nav aria-label="Main">` with four links. The current link has `aria-current="page"`. Detail routes look up the message to choose Inbox or Sent.
- **PriorityMarker**: an inline SVG icon (`aria-hidden="true"`) plus the label. Emergency is a triangle with a bar, urgent is a diamond, routine is a small circle. Emergency also gets the alert colour class.
- **EmergencyBanner**: `role="alert"`, text "EMERGENCY from <name>", an "Open" button.
- **Switch**: a button with `role="switch"` and a visible text label.

### Styling

Plain CSS in `src/ui/styles`. `tokens.css` defines the four seed colours as custom properties, a `--target: 44px` size and the focus outline. `app.css` styles the layout: a single column with a bottom nav by default, and `@media (min-width: 900px)` switches to a two-column grid with the nav on the left. Every `button`, `a`, `input`, `textarea` and `[role="switch"]` has `min-height: var(--target)` and `min-width: var(--target)`. `:focus-visible` gets a 3px outline in the lcd colour. Every text colour and background pair in the CSS must be in `PAIR_LIST`.

## Data Models

No new domain types. The UI reuses `Message`, `Status`, `Priority`, `ErrorCode` from `src/domain`, and `State`, `Event` from `src/sync`. New UI types are `Route`, `Snapshot`, `Services`, `Pair` and `Alerter`, shown above.

Saved data per tab:

| Where | What |
|---|---|
| IndexedDB `pulse-<tabId>`, store `messages` | every message with its list, `attempts` and `nextAt` (written by `saveState`) |
| IndexedDB `pulse-<tabId>`, store `settings` | `device` and `online` (written by `saveState`) |
| `sessionStorage` `pulse.tabId` | the tab id |
| `sessionStorage` `pulse.sound` | the Sound switch |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: The inbox shows every message once, under the right heading, in order (U1)

For any list of messages with distinct ids, rendering the inbox shows each message exactly once. Each message is under the heading for its priority. The headings that appear are in the order EMERGENCY, URGENT, ROUTINE. A heading appears only when its group is not empty. Inside each group the rows follow `orderInbox`, which is newest first.

**Validates: Requirements 13.1, 13.2, 13.3, 13.6**

### Property 2: The status word is always the right word for the status (U2)

For any `Status`, `statusWord(status)` returns the word in the fixed table (queued = "Waiting for signal", sent = "Sent", delivered = "Delivered", read = "Seen", acknowledged = "Got it"). For any message, the status word on its inbox row, its sent row and its detail screen equals `statusWord(message.status)`.

**Validates: Requirements 15.3, 7.5, 5.5**

## Error Handling

- **Bad input** never throws. `store.send` and `finishFirstRun` return `{ ok: false, message }` with a plain sentence, and the screens show it in a `role="alert"` line. Messages never blame the user ("Write a message first.", not "You did not write a message.").
- **Storage failure.** `saveState` runs on the shared save queue, which already swallows a failed write. The Store also wraps the call, so a thrown error leaves the in-memory state working. If `loadState` itself fails on start, the Store treats it as first run with an empty state.
- **Missing APIs.** `navigator.vibrate`, `AudioContext`, `crypto.randomUUID`, `sessionStorage` and `BroadcastChannel` are each checked before use. When one is missing the feature is skipped. A missing `sessionStorage` makes the tab id and the Sound setting live in memory only.
- **Unknown route or message id.** An unknown hash goes to the inbox. An unknown message id shows "We could not find that message." with a link to the inbox.
- **No link.** When the device is offline, the top strip says OFFLINE and waiting messages show "Waiting for signal". The UI never shows a status later than the one in the engine state.

## Testing Strategy

Tools: Vitest, Testing Library, jsdom, `fake-indexeddb` (loaded in `src/test-utils/setup.ts`), fast-check (100 runs, set globally).

**Test helpers.** `src/ui/testing.tsx` (not shipped to the app bundle) builds a Store with `fake-indexeddb`, a `createFakeLink` endpoint, a recording alerter and a controllable clock (`overrideClock`). It renders `<App services={...} />` and returns the Store. Timers use `vi.useFakeTimers()` so `tickMs` and the 250 ms poll can be advanced by hand.

**Component tests** (one file per screen, `src/ui/screens/*.test.tsx`, plus `FirstRun`, `TopStrip`, `Nav`, `EmergencyBanner`, `UpdatePrompt`):

| Test | Checks | Req |
|---|---|---|
| First run saves the name | trimmed name saved, lines present, inbox shown, not shown again after reload | 12, 10 |
| First run rejects bad names | empty and 21 characters show the plain sentence and save nothing | 12.7, 12.8 |
| Inbox grouping order | headings in order, empty group hidden, empty inbox text, 60 character preview | 13 |
| Compose validation and counter | counter "N / 140", empty, too long, empty To, exactly one priority selected, Send disabled | 14 |
| Compose send | offline shows the saved text, online shows "Sent.", both go to `#/sent`, fields clear | 14, 15.8 |
| Sent status words | one row per status shows its word, newest first, waiting count | 15 |
| Detail marks read once | `USER_READ` once for a delivered message, never for a read one, re-render does not repeat | 16.4, 16.5 |
| Got it acknowledges | `USER_ACK` dispatched, button replaced, outbox message has no button, unknown id message | 16 |
| Airplane mode toggles | `WENT_OFFLINE` and `WENT_ONLINE`, `transport.setOnline`, strip shows OFFLINE, reload keeps the setting | 17, 2, 10 |
| Banner and sound | banner text and Open button, beep only after interaction and with Sound on, vibrate called, no alert for old messages | 4 |
| Nav | `aria-current="page"` on exactly one item, correct item on detail routes | 1 |
| Routing | unknown hash goes to inbox, message id is decoded | 18 |
| Update prompt | text and Reload appear only after `onNeedRefresh`, Reload calls `updateSW(true)` | 9 |
| Labels and copy | every button, link, switch and field has an accessible name; no banned word in any screen's text; no `Date.now`, `new Date(` or `Math.random` outside `clock.ts` | 5.3, 7.2, 8.2 |
| Static CSS and config | `app.css` sets the 44px target and `:focus-visible`; `tokens.css` hex values equal the seed colours; `vite.config.ts` has `registerType: "prompt"`; the manifest lists an icon | 5, 6.5, 9 |

**Property tests** (`src/ui/screens/Inbox.property.test.tsx`, `src/ui/copy.property.test.ts`), each 100 runs and tagged with its design property:

- **U1** uses `arbMessages` from `src/test-utils/arbitraries.ts`, made unique by id, and renders the inbox. It reads the headings and `[data-message-id]` rows and compares them with a model that groups `orderInbox`'s result by priority.
- **U2** draws a `Status` from `arbStatus`, renders an inbox row, a sent row and the detail screen for a message with that status, and compares each shown word with the table.

**Contrast test** (`src/ui/contrast.test.ts`): for every pair in `PAIR_LIST`, `contrastRatio` is at least 4.5; the approximate ratios from `design-pulse.md` hold (lcd on night about 14.6, muted on night about 6.9, alert on night about 6.2, night on alert about 6.2); `PAIR_LIST` does not contain alert on lcd or muted on lcd.

**Two-device test** (`src/ui/twoDevices.test.tsx`): two Stores, each with its own fake-indexeddb database and one end of `createFakeLink`, are rendered as Clinic and On-call. The test advances fake timers and calls `deliver()` on the link between steps.
1. Clinic turns Airplane mode on, sends an emergency and a routine to On-call. Clinic shows both as "Waiting for signal" and the top strip says "2 waiting for signal".
2. Clinic turns Airplane mode off. After ticks and delivery, On-call's inbox lists EMERGENCY before ROUTINE, and On-call shows the emergency banner.
3. Clinic's Sent screen shows "Delivered" for both messages.
4. On-call opens the emergency message and presses "Got it". After delivery, Clinic's Sent screen shows "Got it" for that message, and "Delivered" for the routine message.
