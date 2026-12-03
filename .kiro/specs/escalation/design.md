# Design Document

## Feature: escalation

## Overview

An emergency that was delivered but not acknowledged within a timeout is marked NOT ACKNOWLEDGED, pinned to the top of the inbox, and re-alerted on a schedule. The sender sees "No answer yet".

The feature is additive. One new pure module holds the rules. Small new UI files and small edits in existing `src/ui` files show them. Nothing is stored for escalation except one setting.

```
src/domain/
  escalation.ts              pure: constants, deliveredAt, isOverdue, nextReAlertAt, pinOverdue (new)
  escalation.test.ts         example tests (new)
  escalation.property.test.ts   X1 to X6 (new)
  escalation.purity.test.ts  X7 (new)
src/test-utils/
  escalationArbitraries.ts   message and time generators (new)
src/storage/
  escalationSettings.ts      load/save the "Fast escalation" choice (new)
  db.ts                      one new member in the SettingRecord type (edited, type only)
src/ui/
  reAlerts.ts                pure-ish re-alert evaluation over a Map (new)
  escalation.tsx             EscalationProvider, useEscalation, tick and visibility (new)
  components/NotAcknowledged.tsx   label + icon (new)
  components/ReAlertBanner.tsx     "Still waiting: EMERGENCY from <name>" (new)
  copy.ts                    new PHRASES keys (edited)
  App.tsx                    mounts EscalationProvider and ReAlertBanner (edited)
  screens/Inbox.tsx          pinOverdue + label (edited)
  screens/Sent.tsx           "No answer yet" (edited)
  screens/Settings.tsx       "Fast escalation (demo)" switch (edited)
  styles/app.css             .not-ack, .emergency-banner--reminder, reduced-motion rules (edited)
README.md                    "Escalation" section (edited)
```

Not edited: `createMessage`, `advanceStatus`, `receive`, `orderInbox`, `drainOrder`, `nextRetryAt`, `src/domain/index.ts`, `src/sync`, `src/transport`, `src/ui/store.ts`, `src/ui/clock.ts`, `src/ui/sound.ts`, and every function in `src/storage`. UI code imports the new module as `../domain/escalation`, so the domain `index.ts` stays as it is.

```mermaid
flowchart LR
  C[clock.now] --> P[EscalationProvider<br/>tick every 5 s while visible]
  S[(settings store<br/>fastEscalation)] --> P
  P -->|now, timeoutMs| I[Inbox: orderInbox then pinOverdue + label]
  P -->|now, timeoutMs| T[Sent: No answer yet]
  P --> R[reAlerts.evaluate]
  R -->|fire| B[ReAlertBanner]
  R -->|fire| A[Alerter.notify: beep if Sound on and user interacted]
  D[domain/escalation.ts] --> I
  D --> T
  D --> R
```

## Conflicts with existing steering and how this spec handles them

These need the user's attention. The spec does not edit steering files.

1. **`tech.md` says domain functions return `Result<T>`.** The request gives plain return types (`boolean`, `number | null`, `Message[]`). This spec follows the request. The four functions are total: they accept any input of the right type and cannot fail, so there is no error code to return. They never throw and never mutate their input, as `tech.md` requires.
2. **"The existing settings store" and "do not change storage".** The settings store is the `settings` object store, typed by `SettingRecord` in `src/storage/db.ts`. A new record name needs one new member in that union: `{ name: "fastEscalation"; value: boolean }`. This is a type-only line (the relay feature did the same for `room`). No function in `src/storage` changes, and `loadState` already ignores setting names it does not know. If the user does not accept even a type line, the fallback is `sessionStorage`, like Sound. That survives a reload but is lost when the tab is closed, so it is not the recommendation.
3. **Re-alerts cannot use the store's banner.** `Snapshot.banner` is set inside `src/ui/store.ts` only when a message first arrives, and the store may not change. Re-alerts use their own state and their own component (`ReAlertBanner`) in the new provider. The two banners share one screen position, so `ReAlertBanner` renders only while the store banner is empty. A brand-new emergency always wins.
4. **The beep lives behind `Alerter`.** The only public way to play it with the "Sound is on and the user has interacted" checks is `Alerter.notify`, which also vibrates. The provider receives `services.alerter` and calls `notify(message)`. A re-alert therefore vibrates and beeps on devices that can. This is acceptable for an emergency re-alert. Tests use the existing recording alerter.
5. **The Inbox has no per-row EMERGENCY label.** `Inbox.tsx` shows the priority marker as a group heading. For Requirement 6.2 the label must sit "next to its EMERGENCY label", so an Overdue row shows its own small header: the existing `PriorityMarker` for `emergency` followed by `NotAcknowledged`. Other rows are unchanged.
6. **Pinning inside grouped rendering.** The Inbox renders by priority group, filtering the ordered list. All emergencies are already in the first group, so `pinOverdue` changes the order only inside that group: Overdue emergencies first. Other groups are untouched. The result is still "Overdue at the top of the inbox".
7. **The Sent screen and the message detail can disagree.** The request limits the status text to the Sent screen. `MessageDetail` keeps showing "Delivered" or "Seen" for the sender. This is left as is. It is listed as a possible follow-up, not done here.
8. **Both devices need the demo switch.** The setting is saved per device (each tab has its own database). For a two-tab demo, turn the switch on in both tabs. The sender's Delivered_At is the time the sender's device learned of delivery, so the two timers can differ by the network delay. The recipient screen can show NOT ACKNOWLEDGED slightly before or after the sender shows "No answer yet".
9. **Uncommitted changes exist** in `src/ui/components/Nav.tsx`, `TopStrip.tsx`, `src/ui/screens/MessageDetail.tsx` and `src/ui/styles/app.css`. Tasks that edit `app.css` must read the file first and add only new rules.
10. **Existing UI tests may hold fixtures that are now Overdue.** A test that builds an emergency with an old `delivered` entry and a much later fake clock would now show NOT ACKNOWLEDGED. If an existing test fails for that reason, the task fixes the fixture's clock, not the rule.

## Domain: `src/domain/escalation.ts`

Imports only the `Message` type from `./types`. No clock, randomness, DOM, storage or timers. It is covered by the existing purity scan (`purity.test.ts` reads every non-test `.ts` in `src/domain`).

```ts
import type { Message } from "./types";

export const ESCALATION_MS = 120_000;
export const DEMO_ESCALATION_MS = 10_000;
export const MAX_RE_ALERTS = 5;

export function deliveredAt(message: Message): number | null;
export function isOverdue(message: Message, now: number, timeoutMs: number): boolean;
export function nextReAlertAt(message: Message, alertsShown: number, timeoutMs: number): number | null;
export function pinOverdue(ordered: readonly Message[], now: number, timeoutMs: number): Message[];
```

**`deliveredAt`.** Walks `message.history` once and keeps the largest `at` among entries whose status is `"delivered"`. History is append-ordered, so this is the last such entry in normal data. Using the largest `at` keeps the answer stable if two entries share a time. Returns `null` when none.

**`isOverdue`.** Checks in this order and returns false at the first miss: priority is `"emergency"`; status is `"delivered"` or `"read"`; `deliveredAt` is not `null`; `now - d >= timeoutMs`. A status of `"acknowledged"` fails the second check, so it is never Overdue. Because the test is `>=` against a fixed `d`, a later `now` can only keep it true (Requirement 3.1). A non-finite `now` or `timeoutMs` makes the comparison false, so the result is false.

**`nextReAlertAt`.** In order:
1. If `alertsShown >= MAX_RE_ALERTS`, return `null` (this also covers `Infinity`).
2. If the priority is not `"emergency"`, or the status is `"acknowledged"`, return `null`.
3. `d = deliveredAt(message)`; if `null`, return `null`.
4. `shown = alertsShown > 0 ? Math.floor(alertsShown) : 0` (below 0 and `NaN` count as 0).
5. Return `d + timeoutMs * (shown + 1)`.

The result for `shown = 0` equals the moment the message becomes Overdue. So the first Re_Alert fires at the same moment as the NOT ACKNOWLEDGED label, and the next ones follow every `timeoutMs`. With the 2-minute timeout, an alert delivered at time `d` re-alerts at `d + 2 min`, `+ 4 min`, `+ 6 min`, `+ 8 min` and `+ 10 min`, then stops.

**`pinOverdue`.** One pass: Overdue messages go to one array, all others to another; return the first followed by the second. A new array is returned and the input is not touched. The messages themselves are the same objects.

## Time and settings: `src/ui/escalation.tsx`

`EscalationProvider` is mounted in `App` inside `StoreContext.Provider`, so it can read the snapshot. It takes `db` and `alerter`. `App` already has both in `resolved`; it keeps them in state next to `store` so the provider can be rendered once the services exist.

```ts
interface EscalationValue {
  now: number;                 // last evaluated time, from clock.now()
  timeoutMs: number;           // DEMO_ESCALATION_MS when fast, else ESCALATION_MS
  fast: boolean;
  setFast(on: boolean): void;  // updates state, re-reads the clock, saves to the settings store
  reAlert: { id: string; from: string; count: number } | null;
  dismissReAlert(): void;
}
```

- **Clock.** `now` starts as `clock.now()`. A 5000 ms interval sets it again. The interval runs only while `document.visibilityState === "visible"`: it is started on mount if visible, cleared on `hidden`, and started again on `visible` with an immediate re-read. All reads go through `src/ui/clock.ts`. Nothing in the new UI code calls `Date.now`.
- **Setting.** On mount the provider calls `loadFastEscalation(db)`. Until it resolves, `fast` is false. When it resolves, `fast` is set and the next render uses the new timeout. `setFast` saves with `saveFastEscalation(db, on)`. A failed save keeps the choice for this session and does not throw to the screen.
- **Timing accuracy.** Labels and re-alerts can be up to 5 seconds late. With the 10-second demo timeout, that is acceptable and is the stated behaviour (Requirement 9.2).

### Storage helper: `src/storage/escalationSettings.ts`

```ts
loadFastEscalation(db): Promise<boolean>   // true only when the record is { name: "fastEscalation", value: true }; any error or missing record gives false
saveFastEscalation(db, on): Promise<void>  // db.put("settings", { name: "fastEscalation", value: on }); rejects on failure
```

It mirrors `relaySettings.ts`.

### Re-alert evaluation: `src/ui/reAlerts.ts`

```ts
export function evaluateReAlerts(
  inbox: readonly Message[],
  now: number,
  timeoutMs: number,
  shown: Map<string, number>,   // alertsShown per message id, in memory only
): Message[];                   // messages to re-alert now
```

For each message in `inbox`:
1. Skip it unless `isOverdue(message, now, timeoutMs)`.
2. `n = shown.get(id) ?? 0`; `next = nextReAlertAt(message, n, timeoutMs)`. If `next === null` or `now < next`, skip.
3. Add the message to the result. Then raise `n` by at least 1, and keep raising it while `nextReAlertAt(message, n, timeoutMs)` is not `null` and is `<= now`. Store `n`.

Step 3 is an assumption beyond the request text ("then increment alertsShown"). It still increments, but it skips slots that are already in the past. Without it, a page reload (which resets `alertsShown` to 0) or a hidden tab would fire up to 5 alerts one tick apart for the same message. With it, there is one alert per evaluation and the schedule continues from the next future slot. Entries for messages that are no longer Overdue are left in the map; they are harmless and the map dies with the page.

The provider runs `evaluateReAlerts` in an effect that depends on `now`, `timeoutMs` and the inbox. For each returned message it calls `alerter.notify(message)` and sets `reAlert = { id, from, count: count + 1 }`. When several messages fire at once, the banner shows the last one and every one is notified. A second effect clears `reAlert` when its message is no longer Overdue (acknowledged), which also stops further alerts because `isOverdue` is false (Requirement 7.5).

### `ReAlertBanner`

Renders `null` when `reAlert` is `null` or when `snapshot.banner` is set. Otherwise:

```tsx
<div key={count} className="emergency-banner emergency-banner--reminder" role="alert" aria-live="assertive">
  <svg aria-hidden="true" …same triangle icon…/>
  <span className="emergency-banner__text">Still waiting: EMERGENCY from {from}</span>
  <button type="button" className="emergency-banner__open" onClick={open}>Open</button>
</div>
```

`key={count}` remounts it on each Re_Alert, so a screen reader announces it again. `open` clears the banner and goes to `routeToHash({ name: "message", id })`, as the existing banner does. The button keeps the 44 px target from `--target`. The text has the word EMERGENCY and the icon, so it never relies on colour.

### `NotAcknowledged`

```tsx
<span className="not-ack">
  <svg aria-hidden="true" … a clock-with-slash icon, not a triangle …/>
  <span>NOT ACKNOWLEDGED</span>
</span>
```

No animation. Text colour is `alert` on `night`, a pair that is already in `PAIR_LIST`.

## UI changes

**Inbox.** `const { now, timeoutMs } = useEscalation()`. `ordered = orderInbox(inbox)`; `messages = pinOverdue(ordered.ok ? ordered.value : inbox, now, timeoutMs)`. The group rendering is unchanged. Each row computes `isOverdue(m, now, timeoutMs)`. An Overdue row gets `inbox__row--overdue` and the header `<PriorityMarker priority="emergency" /><NotAcknowledged />`. When the message is acknowledged, `isOverdue` is false and the header and class disappear (Requirement 6.6).

**Sent.** `const text = isOverdue(m, now, timeoutMs) ? PHRASES.noAnswer : statusWord(m.status)`. A message is on the Sent screen from the sender side, so its `status` is the sender's view of the other device: `delivered` or `read` means not yet acknowledged, and `acknowledged` shows "Got it" through the existing `statusWord`.

**Settings.** After the Sound switch: `<Switch label="Fast escalation (demo)" checked={fast} onChange={setFast} />`, and, only while `fast` is true, `<p className="settings__note text-muted">Demo mode: alerts escalate after 10 seconds.</p>`. The note is shown only while the switch is on, because it describes what is on. The 10 comes from `DEMO_ESCALATION_MS / 1000` so the text and the value cannot drift.

**Copy (`PHRASES`).** `notAcknowledged: "NOT ACKNOWLEDGED"`, `noAnswer: "No answer yet"`, `stillWaiting(name)`: `Still waiting: EMERGENCY from ${name}`, `fastLabel: "Fast escalation (demo)"`, `demoNote: "Demo mode: alerts escalate after 10 seconds."`. The words follow `plain-language.md`: short, everyday, no blame, no "ack", "sync" or "payload". "Still waiting" and "No answer yet" say what is happening and make no claim that the recipient has seen anything. "NOT ACKNOWLEDGED" is the wording fixed by the request.

## Motion, flashing and contrast

- `.emergency-banner--reminder` is added next to the existing banner rules, before the reduced-motion block. It sets `animation: banner-flash 2s linear forwards;` and nothing else for motion: no slide and no endless pulse. The existing keyframes give about one flash per second, under the limit of 3 per second (Requirement 11.3). The banner then stays still.
- The existing `@media (prefers-reduced-motion: reduce)` block already sets `.emergency-banner { animation: none; … }`. The reminder uses the same base class, so it is covered. A test (below) checks that no animation is declared on `.emergency-banner--reminder` or `.not-ack` outside a `none` rule in that media block, so a later edit cannot break it.
- `.not-ack` uses `--alert` text on the dark row (alert on night, 6.2 : 1). The banner uses the existing night-on-alert fill (night on alert). Both pairs are already in `PAIR_LIST`, so no new pair is needed. If a task needs another pair, it adds it to `PAIR_LIST` first.
- Touch targets stay at `--target: 44px`, and the Open button keeps the visible focus ring.

## Correctness properties

All use fast-check with the global 100 runs from `src/test-utils/setup.ts`. Generators are in `src/test-utils/escalationArbitraries.ts`:

- `arbHistory`: a list of `{ status, at }` entries with non-decreasing `at`, in the order of `STATUS_ORDER`, always starting with `queued`.
- `arbEmergencyDelivered(d)`: an emergency whose history has a `delivered` entry at `d`, with status `delivered` or `read`.
- `arbMessageWithPriority(p)` and `arbAnyMessage`: a message of the given or any priority and status, with a history that fits the status.
- Times are integers from 0 to 1e12 and timeouts are integers from 1 to 1e7, so arithmetic is exact.

| Property | Statement | Requirements |
|---|---|---|
| X1 | For a routine or urgent message and any `now`, `timeoutMs`: `isOverdue` is false. | 2.5 |
| X2 | For a message with status `acknowledged` and any `now`, `timeoutMs`: `isOverdue` is false. | 2.4, 3.2 |
| X3 | For an emergency with status `delivered` or `read`, delivered at `d`: `isOverdue(now)` is false when `now < d + timeoutMs` and true when `now >= d + timeoutMs`. | 2.2, 2.3 |
| X4 | For `t1 <= t2`, if `isOverdue(m, t1, timeoutMs)` then `isOverdue(m, t2, timeoutMs)`, with `m` unchanged. | 3.1 |
| X5 | For an emergency with a `delivered` entry and status other than `acknowledged`, over `k` from 0 to `MAX_RE_ALERTS - 1`: `nextReAlertAt(k)` equals `d + timeoutMs * (k + 1)`, each value is exactly `timeoutMs` above the previous, `nextReAlertAt(MAX_RE_ALERTS + j)` is `null` for `j >= 0`, and the same message with status `acknowledged` gives `null` for every `k`. Also: `alertsShown < 0` gives the same as 0. | 4.2, 4.3, 4.5, 4.7 |
| X6 | `pinOverdue(list, now, timeoutMs)` has the same elements as `list` (same multiset, same length); every Overdue element comes before every non-Overdue element; filtering the output to the Overdue group gives the same sequence as filtering the input, and the same for the other group; the input array is unchanged. | 5.2, 5.3, 5.4, 5.5 |
| X7 | `src/domain/escalation.ts` is among the files `purity.test.ts` scans, has no forbidden reference (`Date.now`, `new Date(`, `Math.random`, `window`, `document`, `indexedDB`, `localStorage`, `setTimeout`, `setInterval`), and imports nothing from `storage`, `transport` or `ui`. | Scope item 1 |

X7 is a new small file, `escalation.purity.test.ts`. It reads the folder the same way `purity.test.ts` does and asserts that `escalation.ts` is in the list, so a rename or move cannot silently drop it from the scan. The existing `purity.test.ts` then runs the real checks on it with no change.

## Example tests

`escalation.test.ts` (domain): no `delivered` entry gives `null`; two `delivered` entries give the later one; the exact boundary (`now - d` equal to `timeoutMs`, and one less); `read` is Overdue, `sent` is not; `alertsShown` of 4, 5, 6, -1, `NaN` and a fraction; `pinOverdue` of an empty list, of a list with no Overdue message, and with all Overdue.

`reAlerts.test.ts` (no React): fires once at the first slot; does not fire early; after a long gap it fires once and then waits for the next future slot; stops at 5; does nothing after acknowledgement; ignores routine and urgent messages.

UI tests use `renderApp` from `src/ui/testing.tsx` with two connected devices, in the same way as `twoDevices.test.tsx`, and the test clock (`clock.advance`). The 5-second interval is faked with `vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })`, so IndexedDB timers keep working. Time moves by `clock.advance(ms)` followed by `vi.advanceTimersByTime(5000)` inside `act`.

1. **Label.** Device B receives an emergency from A. At `delivered + timeout - 1` there is no "NOT ACKNOWLEDGED". After the next tick at or past the timeout, the row shows "NOT ACKNOWLEDGED" and "EMERGENCY", and that row is first. A non-emergency message never shows it.
2. **Pinning.** Two emergencies, the older one Overdue and the newer one not: the older one is listed first.
3. **Re-alert.** At the first slot the text "Still waiting: EMERGENCY from <name>" appears and the recording alerter has one more `notify`. Open is clicked and the banner clears. At the next slot it appears again. After "Got it" on the message, no more banners and no more `notify` calls, even after 10 more minutes of fake time. After 5 alerts, no sixth. With Sound off or no interaction, no beep: this is covered with `createAlerter` and injected `isSoundOn`/`hasInteracted`.
4. **Sent.** On A, the emergency shows "Delivered", then "No answer yet" at the timeout; after B acknowledges, "Got it". A routine message is never "No answer yet".
5. **Demo switch.** With the switch off, nothing happens at 10 seconds and the label appears at 2 minutes. With it on, the label appears at 10 seconds and the text "Demo mode: alerts escalate after 10 seconds." is visible. After unmount and `renderApp` again with the same `tabId`, the switch is still on and the saved record exists in the database.
6. **Visibility.** With `document.visibilityState` set to hidden, advancing 5 seconds does not re-evaluate; returning to visible re-evaluates at once.
7. **Reduced motion (CSS text test).** Reads `app.css` and checks the rule from "Motion, flashing and contrast". jsdom does not run CSS animations, so this guards the source text.
8. **Plain language.** The new strings are checked for the words in the "Words to avoid" table.

## Error handling

- A failed read of the setting gives `fast = false`. A failed save keeps the choice for the session.
- An alerter that throws must not stop the app: the provider wraps `notify` in `try/catch`, as the store does.
- A message with a damaged history (no `delivered` entry) is never Overdue and never re-alerted. It shows as it does today.
- If the clock moves backward, a message may stop being Overdue and the label goes away. Nothing is stored, so it returns when time passes again. This is accepted.
