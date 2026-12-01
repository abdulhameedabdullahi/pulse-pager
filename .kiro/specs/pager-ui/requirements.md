# Requirements Document

## Feature: pager-ui

## Introduction

The pager-ui feature is the React interface for Pulse, located in `src/ui`. It has six screens reached by hash routing: first run, inbox, compose, sent, message detail and settings. The look is a pager: a dark case, a green LCD screen and a red alert light, using the colours in `design-pulse.md`. All text follows `plain-language.md`.

The UI only calls code that already exists. It builds messages with `createMessage` and orders the inbox with `orderInbox` from `src/domain`. It drives the engine through the runner in `src/transport/runner.ts`, and it saves and loads state with `saveState` and `loadState` from `src/storage`. The UI does not change `src/domain`, `src/sync`, `src/transport` or `src/storage`. It only imports from them.

Two browser tabs of the same app act as two devices. Each tab has its own device name and its own airplane-mode switch. The link between them is the simulated `BroadcastChannel` link from offline-queue. It is not a real network.

## Glossary

- **Device_Name**: the trimmed name of this tab's device, 1 to 20 characters. It is the `device` field of the engine `State`.
- **Runner**: the object returned by `createRunner` in `src/transport/runner.ts`. It exposes `dispatch`, `getState` and `stop`.
- **Store**: a small module in `src/ui` that owns the Runner, the Transport and the database, saves state when it changes, and lets React components read the latest state.
- **Airplane_Mode**: the switch in Settings. On means offline. Off means online.
- **Waiting_Count**: the number of messages in the outbox and sent lists whose status is `"queued"`.
- **Status_Word**: the plain word shown for a status. queued = "Waiting for signal", sent = "Sent", delivered = "Delivered", read = "Seen", acknowledged = "Got it".
- **PAIR_LIST**: the list in `src/ui/contrast.ts` of every text colour and background colour pair used in the UI.
- **Clock_Module**: `src/ui/clock.ts`, the only file in `src/ui` that reads the time or makes random ids.
- **Narrow_Screen**: a viewport narrower than 900px. **Wide_Screen**: a viewport 900px wide or wider.
- **Priority_Marker**: the colour, icon and word that show a message's priority.

## Requirements

### Requirement 1: Navigation

**User Story:** As a user on a phone or a desktop, I want a navigation bar that fits my screen, so that I can reach every main screen with one tap.

#### Acceptance criteria

1. THE UI SHALL show a navigation bar with the items Inbox, Compose, Sent and Settings.
2. WHILE the viewport is a Narrow_Screen, THE UI SHALL show the navigation bar at the bottom of the screen.
3. WHILE the viewport is a Wide_Screen, THE UI SHALL show the navigation bar at the left of the screen.
4. THE UI SHALL set `aria-current="page"` on the navigation item for the current screen and on no other item.
5. WHILE the current screen is a message detail, THE UI SHALL mark the Inbox item as current when the message is in the inbox, and the Sent item as current when the message is in the outbox or sent list.
6. THE layout SHALL work without horizontal scrolling at a viewport width of 360px and at every width above it.

### Requirement 2: Top strip

**User Story:** As a user, I want to always see who I am and whether I have signal, so that I know what will happen to my messages.

#### Acceptance criteria

1. WHILE a Device_Name exists, THE UI SHALL show a top strip on every screen except first run.
2. THE top strip SHALL show the Device_Name.
3. THE top strip SHALL show the word "ONLINE" when the engine state is online and the word "OFFLINE" when it is not.
4. THE top strip SHALL show the Waiting_Count as "N waiting for signal" when N is greater than 0.
5. WHEN the Waiting_Count is 0, THE top strip SHALL NOT show the waiting text.
6. WHEN the engine state changes, THE top strip SHALL show the new values without a page reload.

### Requirement 3: Priority is never colour alone

**User Story:** As a user who may not see colour well, or who is reading in a hurry, I want priority shown in more than one way, so that I never miss an emergency.

#### Acceptance criteria

1. WHEN the UI shows an emergency message or heading, THE UI SHALL show the emergency colour, an emergency icon and the word "EMERGENCY".
2. WHEN the UI shows an urgent message or heading, THE UI SHALL show an urgent icon and the word "URGENT".
3. WHEN the UI shows a routine message or heading, THE UI SHALL show the word "ROUTINE".
4. THE emergency icon and the urgent icon SHALL be different shapes.
5. THE UI SHALL NOT use colour as the only sign of priority anywhere.
6. THE UI SHALL mark every icon as decorative for screen readers, so that the word is the accessible name.

### Requirement 4: Emergency alert

**User Story:** As an on-call user, I want a clear alert when an emergency arrives, so that I can open it at once.

#### Acceptance criteria

1. WHEN a message with priority `"emergency"` arrives in the inbox while the app is running, THE UI SHALL show a banner at the top of the screen with the text "EMERGENCY from <name>", where <name> is the sender, and a button "Open".
2. WHEN the user presses "Open", THE UI SHALL go to that message's detail screen and hide the banner.
3. WHEN an emergency message arrives, THE UI SHALL play one short beep only if the user has already interacted with the page and Sound is on.
4. WHEN an emergency message arrives, THE UI SHALL call `navigator.vibrate` if `navigator.vibrate` exists.
5. IF `navigator.vibrate` or audio is not available, THEN THE UI SHALL continue without an error.
6. THE UI SHALL NOT show the banner, beep or vibrate for emergency messages that were already in the inbox when the app started.
7. THE Settings screen SHALL have a Sound switch, on by default.
8. WHILE Sound is off, THE UI SHALL NOT play the beep.
9. THE banner SHALL be announced to screen readers as an alert.

### Requirement 5: Touch targets, labels and focus

**User Story:** As a user with big thumbs, a screen reader or only a keyboard, I want controls that are easy to hit, named and visible, so that I can use Pulse under stress.

#### Acceptance criteria

1. THE UI SHALL make every button, link, switch, text field and other tap target at least 44px high.
2. THE UI SHALL make every button, link, switch and other tap target at least 44px wide.
3. THE UI SHALL give every control a visible label or an `aria-label`.
4. THE UI SHALL show a visible focus outline on every interactive element when it has keyboard focus.
5. THE UI SHALL show statuses as text, not only as icons.

### Requirement 6: Contrast

**User Story:** As a user in bright light or with low vision, I want text I can read, so that I do not misread an alert.

#### Acceptance criteria

1. THE UI SHALL define every text and background colour pair it uses in the PAIR_LIST, using the seed colours from `design-pulse.md`.
2. THE contrast ratio of every pair in the PAIR_LIST SHALL be at least 4.5:1.
3. THE PAIR_LIST SHALL NOT contain the pairs alert on lcd or muted on lcd.
4. THE UI SHALL NOT use a text and background pair that is not in the PAIR_LIST.
5. THE CSS colour values for the seed colours SHALL equal the hex values in `design-pulse.md`.

### Requirement 7: Plain language

**User Story:** As a person reading in a hurry, I want short plain words, so that I understand what is happening and what I can do.

#### Acceptance criteria

1. THE UI text SHALL use the fixed phrases from `plain-language.md`: "Waiting for signal", "Sent when you are back online", "Messages can be up to 140 characters." and "Write a message first."
2. THE UI text SHALL NOT contain the words sync, syncing, payload, queue, queued, ack, "offline mode", "no connectivity", "error code" or "exception".
3. THE UI error messages SHALL say what happened in a plain sentence and SHALL NOT blame the user.
4. THE UI SHALL NOT say or suggest that Pulse works with no connection, or that it can be used instead of calling emergency services.
5. THE UI SHALL NOT show "Delivered" or any later status word before the engine state confirms that status.
6. WHILE a message is waiting, THE UI SHALL say the message is waiting and SHALL NOT say it was sent.

### Requirement 8: Clock and ids in one place

**User Story:** As a developer, I want time and ids to come from one small module, so that tests can control them and the rest of the UI stays predictable.

#### Acceptance criteria

1. THE Clock_Module SHALL export `now()`, which returns the current time in epoch milliseconds, and `newId()`, which returns a new message id.
2. THE UI SHALL NOT call `Date.now`, `new Date(` or `Math.random` in any file in `src/ui` other than the Clock_Module.
3. THE UI SHALL get every timestamp and message id from the Clock_Module.
4. THE Clock_Module SHALL export a function that formats a timestamp for display, so that no other UI file needs `Date`.
5. THE Clock_Module SHALL let tests replace `now()` and `newId()`.

### Requirement 9: Offline app shell and update prompt

**User Story:** As a user with poor signal, I want the app itself to open without a connection, and to choose when to update, so that an update never surprises me.

#### Acceptance criteria

1. THE app SHALL be a PWA built with `vite-plugin-pwa` with `registerType` set to `"prompt"`.
2. THE app SHALL cache its shell so that it opens when the device has no connection after the first visit.
3. THE web app manifest SHALL list an icon. A placeholder icon file is allowed.
4. WHEN a new version of the app is waiting, THE UI SHALL show the text "A new version is ready." and a button "Reload".
5. WHEN the user presses "Reload", THE UI SHALL activate the waiting version and reload the page.
6. WHILE no new version is waiting, THE UI SHALL NOT show the update text.
7. THE UI SHALL NOT reload the page by itself when a new version is waiting.

### Requirement 10: State survives a reload

**User Story:** As a user, I want Pulse to be as I left it after I reload, so that I do not lose my name, my setting or my messages.

#### Acceptance criteria

1. WHEN the app starts, THE UI SHALL read the saved state from storage with `loadState` before it shows any screen other than a loading screen.
2. WHEN the app has been reloaded, THE UI SHALL show the same Device_Name that was saved.
3. WHEN the app has been reloaded, THE UI SHALL show the same Airplane_Mode setting that was saved.
4. WHEN the app has been reloaded, THE UI SHALL show every message in the outbox, sent and inbox lists with the status it had when it was saved.
5. WHEN the engine state changes, THE UI SHALL save it with `saveState`.
6. IF saving fails, THEN THE UI SHALL keep working with the in-memory state.
7. WHEN the app starts with a saved Device_Name, THE UI SHALL start the runner, set the transport to match the saved online setting, and dispatch `WENT_ONLINE` when the saved setting is online.
8. THE UI SHALL keep the saved data of each tab separate, so that two tabs on one browser act as two devices.

### Requirement 11: Two tabs as two devices

**User Story:** As someone showing the demo, I want two tabs to exchange alerts, so that I can show the offline queue working.

#### Acceptance criteria

1. WHEN Tab 1 has the Device_Name "Clinic" and Tab 2 has the Device_Name "On-call", THE UI in each tab SHALL send and receive alerts through the offline-queue runner and `BroadcastChannel` transport.
2. WHILE Airplane_Mode is on in a tab, THE UI in that tab SHALL send nothing and receive nothing.
3. WHEN Airplane_Mode is turned off in a tab that has waiting messages, THE UI SHALL let the runner send them without further action from the user.
4. WHEN On-call opens a message and presses "Got it", THE UI in the Clinic tab SHALL show that message as "Got it".
5. THE UI SHALL say in Settings and on first run that the demo link works between tabs on one device.

### Requirement 12: First run

**User Story:** As a new user, I want to name my device and see what Pulse is not, so that I start with the right idea.

#### Acceptance criteria

1. WHEN no Device_Name is saved, THE UI SHALL show the first-run screen and no other screen.
2. THE first-run screen SHALL show a labelled text field for the device name.
3. THE first-run screen SHALL show the line "Pulse is not a replacement for emergency services."
4. THE first-run screen SHALL show the line "This demo link works between tabs on one device."
5. THE first-run screen SHALL show a "Continue" button.
6. WHEN the user presses "Continue" with a name of 1 to 20 characters after trimming, THE UI SHALL save the trimmed name, start the runner and go to the inbox.
7. IF the trimmed name is empty, THEN THE UI SHALL NOT save it and SHALL say "Write a name first."
8. IF the trimmed name is longer than 20 characters, THEN THE UI SHALL NOT save it and SHALL say "Names can be up to 20 characters."
9. WHEN a Device_Name is saved, THE UI SHALL NOT show the first-run screen again.
10. WHEN the first run finishes, THE UI SHALL start with Airplane_Mode off, so the device is online.

### Requirement 13: Inbox

**User Story:** As a recipient, I want my alerts grouped by priority, so that I see the most important first.

#### Acceptance criteria

1. THE inbox SHALL group messages under the headings "EMERGENCY", "URGENT" and "ROUTINE", in that order, using `orderInbox` for the order inside the groups.
2. THE inbox SHALL hide a heading when its group has no messages.
3. THE inbox SHALL show every inbox message exactly once.
4. THE inbox row for a message SHALL show the sender, the first 60 characters of the body, the time and the Status_Word.
5. IF a body is longer than 60 characters, THEN THE inbox row SHALL show the first 60 characters followed by "…".
6. WHEN the inbox has no messages, THE inbox SHALL show "No alerts yet." and no headings.
7. WHEN the user presses a row, THE UI SHALL go to `#/message/<id>` for that message.
8. THE inbox SHALL show each group's Priority_Marker next to its heading.

### Requirement 14: Compose

**User Story:** As a sender, I want to write a short alert and choose how urgent it is, so that the right person sees it at the right level.

#### Acceptance criteria

1. THE compose screen SHALL show a labelled text field "To" for the name of the other device.
2. THE compose screen SHALL show a labelled multi-line field "Message".
3. THE compose screen SHALL show a counter in the form "N / 140", where N is the length of the message after trimming.
4. THE compose screen SHALL show three large priority buttons, Routine, Urgent and Emergency, with exactly one selected at all times.
5. WHEN the compose screen opens, THE UI SHALL select Routine.
6. THE compose screen SHALL show a Send button.
7. WHILE `createMessage` would reject the input, THE Send button SHALL be disabled.
8. WHILE the trimmed message is empty, THE compose screen SHALL show "Write a message first."
9. WHILE the trimmed message is longer than 140 characters, THE compose screen SHALL show "Messages can be up to 140 characters."
10. WHILE the trimmed To field is empty, THE Send button SHALL be disabled and THE compose screen SHALL show "Write who it is for first."
11. WHEN the user presses Send with valid input, THE UI SHALL build the message with `createMessage` using the Clock_Module for the id and the time, and SHALL dispatch `SEND_REQUESTED` to the Runner.
12. WHEN the message has been dispatched and it is still waiting, THE UI SHALL show "Saved. Sent when you are back online." and go to `#/sent`.
13. WHEN the message has been dispatched and it has left the device, THE UI SHALL show "Sent." and go to `#/sent`.
14. WHEN the device is offline at the moment of sending, THE UI SHALL show "Saved. Sent when you are back online."
15. WHEN the message has been dispatched, THE UI SHALL clear the compose fields.

### Requirement 15: Sent

**User Story:** As a sender, I want to see where each of my alerts is, so that I know whether anyone has it.

#### Acceptance criteria

1. THE sent screen SHALL show the messages from the outbox and sent lists in one list, newest first.
2. THE sent screen SHALL show, for each message, the recipient, the first 60 characters of the body, the time, the Priority_Marker and a status line with the Status_Word.
3. THE UI SHALL map statuses to words exactly as follows: queued = "Waiting for signal", sent = "Sent", delivered = "Delivered", read = "Seen", acknowledged = "Got it".
4. WHEN the Waiting_Count is greater than 0, THE sent screen SHALL show "N waiting for signal" at the top.
5. WHEN the sent and outbox lists are empty, THE sent screen SHALL show "Nothing sent yet."
6. WHEN the user presses a row, THE UI SHALL go to `#/message/<id>` for that message.
7. WHEN the Clinic tab has sent a message and On-call has received it, THE sent screen SHALL change that message's status line from "Sent" to "Delivered" without a page reload.
8. WHEN the sent screen opens after a send, THE UI SHALL show the confirmation text from the compose screen above the list until the user leaves the screen.

### Requirement 16: Message detail

**User Story:** As a user, I want to read one message in full and respond to it, so that the sender knows I have it.

#### Acceptance criteria

1. THE detail screen SHALL show the sender, the recipient, the full body, the Priority_Marker and the Status_Word.
2. THE detail screen SHALL show the status history, with the Status_Word and the time of each entry.
3. WHERE the message is in the inbox, THE detail screen SHALL show a button "Got it".
4. WHEN the user opens a message in the inbox whose status is `"delivered"`, THE UI SHALL dispatch `USER_READ` for that message once.
5. WHEN the user opens a message in the inbox whose status is `"read"` or `"acknowledged"`, THE UI SHALL NOT dispatch `USER_READ`.
6. WHEN the user presses "Got it", THE UI SHALL dispatch `USER_ACK` for that message.
7. WHEN a message is acknowledged, THE detail screen SHALL replace the "Got it" button with the text "You said: Got it" so that it cannot be pressed twice.
8. IF no message has the id in the address, THEN THE detail screen SHALL say "We could not find that message." and show a link to the inbox.
9. WHERE the message is in the outbox or sent list, THE detail screen SHALL NOT show the "Got it" button.

### Requirement 17: Settings

**User Story:** As a user, I want one place to turn off my signal, see my name and control sound, so that I can show the demo and stay in control.

#### Acceptance criteria

1. THE settings screen SHALL show an Airplane mode switch, on meaning offline.
2. WHEN the user turns Airplane mode on, THE UI SHALL dispatch `WENT_OFFLINE` to the Runner and SHALL call `transport.setOnline(false)`.
3. WHEN the user turns Airplane mode off, THE UI SHALL dispatch `WENT_ONLINE` with the time from the Clock_Module to the Runner and SHALL call `transport.setOnline(true)`.
4. THE settings screen SHALL show the Device_Name.
5. THE settings screen SHALL show a note that the link is a simulation between tabs on one device and is not a real network.
6. THE settings screen SHALL show a Sound switch, on by default.
7. WHEN Airplane mode changes, THE UI SHALL save the state so that the setting survives a reload.
8. THE switch state SHALL always match the engine state, and SHALL be exposed to assistive technology as a switch with a checked state.

### Requirement 18: Routing

**User Story:** As a user, I want each screen to have its own address, so that the back button and a reload take me to the right place.

#### Acceptance criteria

1. THE UI SHALL use these hash routes: `#/inbox`, `#/compose`, `#/sent`, `#/message/:id` and `#/settings`.
2. WHEN the address has no hash or an unknown hash, THE UI SHALL show the inbox and SHALL set the hash to `#/inbox`.
3. WHEN the hash changes, THE UI SHALL show the matching screen without a page reload.
4. WHEN the page is reloaded on a route, THE UI SHALL show the same route.
5. WHEN the id in `#/message/:id` contains characters that need encoding, THE UI SHALL decode it before it looks up the message.
