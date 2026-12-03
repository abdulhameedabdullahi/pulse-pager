# Requirements Document

## Feature: escalation

## Introduction

An emergency alert can be delivered and still go unanswered. The recipient may be away from the device, or may not have noticed it. The escalation feature handles this case. When an emergency alert has been delivered but not acknowledged within a timeout, Pulse does four things:

- Marks the alert **NOT ACKNOWLEDGED** in the recipient's inbox.
- Pins it to the top of the inbox.
- Alerts the recipient again, on a schedule, up to 5 times.
- Shows the sender "No answer yet".

The feature adds one new pure module, `src/domain/escalation.ts`, and small additions in `src/ui`. It does not change `createMessage`, `advanceStatus`, `receive`, `orderInbox`, `drainOrder`, `nextRetryAt`, the sync engine, the transports or `src/storage`. Escalation reads the message history that already exists. It adds no new status, no new envelope and no new message field.

Escalation never claims that anyone has seen an alert. "No answer yet" means only that no acknowledgement has arrived. Pulse is not a replacement for emergency services, and nothing in this feature says otherwise. All user-facing text follows `plain-language.md`.

## Glossary

- **Escalation_Module**: `src/domain/escalation.ts`. It is pure: no clock, randomness, DOM, storage or timers. Time and settings arrive as arguments.
- **Timeout**: the number of milliseconds an emergency may stay unacknowledged after delivery. It is `ESCALATION_MS` (120000, 2 minutes) or `DEMO_ESCALATION_MS` (10000, 10 seconds).
- **Delivered_At**: the time of the latest `"delivered"` entry in a message's `history`, or `null` when there is none.
- **Overdue**: the state of an emergency that `isOverdue` reports as true.
- **Re_Alert**: showing the emergency banner again, with sound, for an Overdue message in the inbox.
- **Alerts_Shown**: the number of Re_Alerts already shown for one message in this page session. It is kept in memory only.
- **MAX_RE_ALERTS**: 5. The most Re_Alerts shown for one message.
- **Fast_Escalation**: the Settings switch "Fast escalation (demo)". When on, the Timeout is `DEMO_ESCALATION_MS`.
- **Clock_Module**: `src/ui/clock.ts`, the only UI file that reads the current time.
- **Settings_Store**: the existing `settings` object store in IndexedDB, reached through `PulseDatabase`.

## Requirements

### Requirement 1: Delivered_At

**User Story:** As a developer, I want one place that says when a message was delivered, so that every escalation rule uses the same time.

#### Acceptance criteria

1. THE Escalation_Module SHALL export `deliveredAt(message)`.
2. WHEN `message.history` has one or more entries with status `"delivered"`, THE `deliveredAt` function SHALL return the `at` value of the latest such entry.
3. WHEN `message.history` has no entry with status `"delivered"`, THE `deliveredAt` function SHALL return `null`.
4. THE Escalation_Module SHALL export the constants `ESCALATION_MS` (120000), `DEMO_ESCALATION_MS` (10000) and `MAX_RE_ALERTS` (5).

### Requirement 2: Overdue

**User Story:** As a recipient, I want an unanswered emergency to be recognised exactly and only when it is late, so that Pulse never raises a false alarm.

#### Acceptance criteria

1. THE Escalation_Module SHALL export `isOverdue(message, now, timeoutMs)` returning a boolean.
2. THE `isOverdue` function SHALL return true only when all of these hold: the priority is `"emergency"`, the status is `"delivered"` or `"read"`, `deliveredAt(message)` is not `null`, and `now` minus `deliveredAt(message)` is at least `timeoutMs`.
3. IF any one of those conditions does not hold, THEN THE `isOverdue` function SHALL return false.
4. THE `isOverdue` function SHALL return false for a message whose status is `"acknowledged"`.
5. THE `isOverdue` function SHALL return false for every `"routine"` and `"urgent"` message.

### Requirement 3: Overdue stays overdue

**User Story:** As a recipient, I want an overdue alert to stay marked until I answer it, so that it cannot disappear by itself.

#### Acceptance criteria

1. WHEN `isOverdue` is true for a message at time `t`, THE `isOverdue` function SHALL be true for that message at every later time, while its status does not change.
2. WHEN the status of a message becomes `"acknowledged"`, THE `isOverdue` function SHALL return false for that message.

### Requirement 4: Re-alert schedule

**User Story:** As a recipient, I want repeated reminders at fixed gaps, so that I am reminded without being flooded.

#### Acceptance criteria

1. THE Escalation_Module SHALL export `nextReAlertAt(message, alertsShown, timeoutMs)` returning `number | null`.
2. WHEN `alertsShown` is from 0 up to `MAX_RE_ALERTS` minus 1, the message is an emergency, its status is not `"acknowledged"` and `deliveredAt(message)` is not `null`, THE `nextReAlertAt` function SHALL return `deliveredAt(message)` plus `timeoutMs` times (`alertsShown` plus 1).
3. WHEN `alertsShown` is `MAX_RE_ALERTS` or more, THE `nextReAlertAt` function SHALL return `null`.
4. WHEN the message is not an emergency, THE `nextReAlertAt` function SHALL return `null`.
5. WHEN the status of the message is `"acknowledged"`, THE `nextReAlertAt` function SHALL return `null`.
6. WHEN `deliveredAt(message)` is `null`, THE `nextReAlertAt` function SHALL return `null`.
7. WHEN `alertsShown` is below 0, THE `nextReAlertAt` function SHALL treat it as 0.

### Requirement 5: Pinning

**User Story:** As a recipient, I want overdue alerts at the top of my inbox, so that I see them first.

#### Acceptance criteria

1. THE Escalation_Module SHALL export `pinOverdue(ordered, now, timeoutMs)` returning `Message[]`.
2. THE `pinOverdue` function SHALL return every Overdue message first and every other message after them.
3. THE `pinOverdue` function SHALL keep the relative order of the messages inside each of the two groups.
4. THE `pinOverdue` function SHALL return exactly the messages it was given: it adds none, removes none and changes none.
5. THE `pinOverdue` function SHALL NOT change its input array.

### Requirement 6: Inbox label and order

**User Story:** As a recipient, I want an overdue emergency to say so in words and with an icon, so that I do not depend on colour to see it.

#### Acceptance criteria

1. THE Inbox SHALL order its messages with `orderInbox` first and `pinOverdue` second.
2. WHEN a message in the Inbox is Overdue, THE Inbox SHALL show the text "NOT ACKNOWLEDGED" next to the "EMERGENCY" label of that message.
3. WHEN a message in the Inbox is Overdue, THE Inbox SHALL show an icon next to the text "NOT ACKNOWLEDGED". The icon SHALL be different from the EMERGENCY triangle.
4. THE Inbox SHALL NOT use colour alone to show that a message is Overdue.
5. WHEN a message is not Overdue, THE Inbox SHALL NOT show "NOT ACKNOWLEDGED" for it.
6. WHEN an Overdue message is acknowledged, THE Inbox SHALL remove the "NOT ACKNOWLEDGED" text and the icon from it, and SHALL return it to its place from `orderInbox`.

### Requirement 7: Re-alerts

**User Story:** As a recipient, I want to be alerted again while I have not answered, so that a missed emergency gets a second chance.

#### Acceptance criteria

1. FOR each Overdue message in the inbox, WHEN the current time reaches `nextReAlertAt(message, alertsShown, timeoutMs)`, THE UI SHALL show the emergency banner again with the text "Still waiting: EMERGENCY from <name>", where `<name>` is the `from` value of the message.
2. WHEN a Re_Alert is shown, THE UI SHALL play the beep if Sound is on and the user has interacted with the page.
3. WHEN a Re_Alert is shown, THE UI SHALL then increase `alertsShown` for that message.
4. THE UI SHALL keep `alertsShown` in memory for the page session only. THE UI SHALL NOT write it to storage.
5. WHEN a message is acknowledged, THE UI SHALL stop Re_Alerts for it and SHALL remove its re-alert banner.
6. WHEN `nextReAlertAt` returns `null` for a message, THE UI SHALL NOT show a Re_Alert for it.
7. THE UI SHALL show at most `MAX_RE_ALERTS` Re_Alerts for one message in one page session.

### Requirement 8: Sender status text

**User Story:** As a sender, I want to know when my emergency has been delivered but nobody has answered, so that I can try another way to reach them.

#### Acceptance criteria

1. WHEN a message on the Sent screen is an emergency, the other device has not acknowledged it, and it is Overdue, THE Sent screen SHALL show the status line "No answer yet" instead of "Delivered" or "Seen".
2. WHEN the other device has acknowledged the message, THE Sent screen SHALL show "Got it".
3. WHEN a message on the Sent screen is not Overdue, THE Sent screen SHALL show its status text as it does today.
4. THE Sent screen SHALL show "No answer yet" as text, not as an icon or colour alone.

### Requirement 9: Time source and refresh

**User Story:** As a user, I want the screen to notice that time has passed without me touching it, so that labels and re-alerts appear on their own.

#### Acceptance criteria

1. THE UI SHALL read the current time only from the Clock_Module.
2. WHILE the page is visible, THE UI SHALL read the time again and re-evaluate every 5 seconds.
3. WHEN the page changes from hidden to visible, THE UI SHALL re-evaluate at once.
4. WHILE the page is hidden, THE UI SHALL NOT run the 5-second re-evaluation.

### Requirement 10: Fast escalation switch

**User Story:** As someone giving a demo, I want escalation to happen in seconds, so that I can show it without waiting 2 minutes.

#### Acceptance criteria

1. THE Settings screen SHALL show a switch with the label "Fast escalation (demo)".
2. WHILE the switch is on, THE UI SHALL use `DEMO_ESCALATION_MS` (10 seconds) as the Timeout.
3. WHILE the switch is off, THE UI SHALL use `ESCALATION_MS` (2 minutes) as the Timeout.
4. THE switch SHALL be off when no choice has been saved.
5. WHEN the user changes the switch, THE UI SHALL save the choice in the Settings_Store.
6. WHEN the page is reloaded, THE UI SHALL restore the saved choice.
7. WHILE the switch is on, THE Settings screen SHALL show the plain text "Demo mode: alerts escalate after 10 seconds."
8. WHEN the user changes the switch, THE UI SHALL use the new Timeout at the next evaluation, for every message.

### Requirement 11: Motion and flashing

**User Story:** As a user who is sensitive to motion or flashing, I want alerts that I can see without being harmed by them.

#### Acceptance criteria

1. WHERE the user has set `prefers-reduced-motion: reduce`, THE re-alert banner SHALL NOT flash, pulse or slide.
2. WHERE the user has set `prefers-reduced-motion: reduce`, THE "NOT ACKNOWLEDGED" label SHALL NOT animate.
3. THE re-alert banner SHALL NOT flash more than 3 times in any one second.
4. THE re-alert banner and its flashes SHALL keep the text and the contrast pairs listed in `PAIR_LIST` in `src/ui/contrast.ts`.

### Requirement 12: Plain language and documentation

**User Story:** As a person reading Pulse in a hurry, I want short, clear words, and as a new user I want the README to explain escalation.

#### Acceptance criteria

1. THE new user-facing text SHALL follow `plain-language.md`: short sentences, everyday words, no blame, and none of the words in its "Words to avoid" table.
2. THE new text SHALL NOT say or suggest that Pulse can replace emergency services, or that an alert has been seen when it has not.
3. THE README SHALL have a short section that explains what escalation does, what the timeouts are and what the "Fast escalation (demo)" switch does.

## Property-based tests (fast-check, 100 runs each)

These are required by the request. The properties are numbered X1 to X7. Each is mapped to the requirement it checks.

| Property | Statement | Requirements |
|---|---|---|
| X1 Only emergencies | `isOverdue` is false for every routine or urgent message, for any times. | 2.5 |
| X2 Acknowledged is never overdue | `isOverdue` is false for every acknowledged message, for any times. | 2.4, 3.2 |
| X3 Boundary | For an emergency delivered at time `d` with status delivered or read, `isOverdue` is false when `now` is below `d` plus `timeoutMs`, and true when `now` is at or above it. | 2.2, 2.3 |
| X4 Monotonic | If `isOverdue` is true at time `t`, it is true at every later time while the status is unchanged. | 3.1 |
| X5 Re-alert schedule | `nextReAlertAt` is strictly increasing in `alertsShown`, spaced exactly `timeoutMs` apart, and `null` at `MAX_RE_ALERTS` or after acknowledgement. | 4.2, 4.3, 4.5 |
| X6 Pinning | `pinOverdue` output is a permutation of the input, all Overdue messages come first, and the relative order inside both groups is unchanged. | 5.2, 5.3, 5.4 |
| X7 Purity scan | The existing purity scan covers `src/domain/escalation.ts` and passes. | Scope item 1 |

UI tests (fake clock) cover requirements 6, 7, 8, 9 and 10. See `design.md`.
