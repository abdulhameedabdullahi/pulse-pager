# Requirements Document
## Feature: relay-transport
## Introduction
The relay-transport feature lets two Pulse devices on different machines exchange alerts through a small internet relay. It adds a second `Transport` next to the existing simulated `BroadcastChannel` link. It does not replace that link.

The feature has four parts:
- `api/`: two Vercel serverless functions, `send` and `poll`.
- `src/relay`: pure validation, a `Store` interface, an in-memory store and a thin Upstash Redis REST adapter.
- `src/transport/relay.ts`: `RelayTransport`, which implements the existing `Transport` interface.
- UI: a Room code field in Settings and on the first-run screen, and the choice of transport.

Nothing in `src/domain`, `src/sync` or `src/transport/broadcast.ts` changes. The sync engine, the runner and the receive rules stay as they are. The relay only moves envelopes. Delivery stays safe when an envelope arrives twice, because `receive` in the domain is idempotent.

The relay needs an internet connection. Pulse does not claim to work without one. An alert waits on the device while there is no connection. It is sent when the connection returns. All user-facing text follows `plain-language.md`.
## Glossary
- **Relay**: the two serverless functions in `api/` and the store behind them.
- **Room**: a shared space named by a Room_Code. Every device that uses the same Room_Code is in the same room.
- **Room_Code**: 6 to 32 characters from `a-z`, `0-9` and `-`.
- **Device_Name**: the trimmed name of a device, 1 to 20 characters, with no control characters. It is `state.device` in the sync engine. The character `*` is not allowed as a Device_Name, because `*` means every other device in the recipient field.
- **Envelope**: one of the three kinds in `src/sync/types.ts`: `MESSAGE`, `STATUS` or `HELLO`.
- **Mailbox**: the ordered list of envelopes waiting for one device in one room.
- **Seq**: the sequence number of an envelope in a Mailbox. It starts at 1 and grows by one for each write to that Mailbox.
- **Cursor**: the highest Seq a device has already received from its Mailbox. A new device has Cursor 0.
- **Known_Device**: a device that has sent to, or polled, the room in the last 24 hours.
- **Store**: the interface in `src/relay` with `append`, `readSince`, `listDevices` and `touch`.
- **Rate_Limiter**: the part of the relay that counts sends per room per minute. Both Store implementations also provide it.
- **RelayTransport**: the class in `src/transport/relay.ts` that implements `Transport` by calling the Relay.
- **Relay_Config**: the small object the UI uses to read and save the Room_Code and to switch transport.
- **Plain_Warning**: the text "Alerts pass through a shared relay and stay there for up to 24 hours. Do not send private information."
## Requirements
### Requirement 1: Room and device validation
**User Story:** As the owner of the relay, I want every request checked before anything is stored, so that bad input never reaches the store.
#### Acceptance criteria
1. THE Relay SHALL accept a Room_Code only when it is 6 to 32 characters long and every character is `a-z`, `0-9` or `-`.
2. THE Relay SHALL trim a Device_Name and then accept it only when it is 1 to 20 characters long, has no control characters (code points 0 to 31 and 127 to 159) and is not `*`.
3. THE Relay SHALL accept `*` as the recipient `to` of a send, and SHALL accept any other recipient only when it is a valid Device_Name.
4. IF the room, `from` or `to` of a send is not valid, THEN THE send function SHALL return status 400 with the error code `BAD_ROOM` or `BAD_DEVICE` and SHALL store nothing.
5. IF the room or `device` of a poll is not valid, THEN THE poll function SHALL return status 400 with the error code `BAD_ROOM` or `BAD_DEVICE`.
6. IF a send body is not valid JSON or not an object, THEN THE send function SHALL return status 400 with the error code `BAD_JSON` and SHALL store nothing.
7. THE Relay SHALL use the trimmed Device_Name for every key and every stored value.
8. A 400 response SHALL have the body `{ "error": "<CODE>" }` with no other fields.
### Requirement 2: Envelope validation
**User Story:** As the owner of the relay, I want only well-formed, small envelopes stored, so that the relay cannot be filled with junk.
#### Acceptance criteria
1. THE Relay SHALL accept an envelope only when its `kind` is `MESSAGE`, `STATUS` or `HELLO`.
2. A `MESSAGE` envelope SHALL have a `message` with a string `id`, `from`, `to` and `body`, a `priority` of `routine`, `urgent` or `emergency`, a finite number `createdAt`, a `status` that is one of the five statuses, and a `history` list of entries with a status and a finite number `at`.
3. A `STATUS` envelope SHALL have a string `id`, a `status` that is one of the five statuses and a finite number `at`.
4. A `HELLO` envelope SHALL have a string `device`.
5. THE Relay SHALL store only the known fields of a valid envelope and SHALL drop any other field.
6. THE serialised envelope (`JSON.stringify`, measured in UTF-8 bytes) SHALL be at most 4096 bytes.
7. IF the envelope is missing, has an unknown kind, has a missing or wrongly typed field, THEN THE send function SHALL return status 400 with the error code `BAD_ENVELOPE` and SHALL store nothing.
8. IF the serialised envelope is larger than 4096 bytes, THEN THE send function SHALL return status 400 with the error code `ENVELOPE_TOO_LARGE` and SHALL store nothing.
### Requirement 3: Storing in mailboxes
**User Story:** As a sender, I want my alert stored for the right device or devices in order, so that each one receives it once and in sequence.
#### Acceptance criteria
1. WHEN a valid send names a device in `to`, THE Relay SHALL append the envelope to the Mailbox of that device in that room.
2. WHEN a valid send has `to` set to `*`, THE Relay SHALL append the envelope to the Mailbox of every Known_Device in the room except `from`.
3. THE Relay SHALL give each appended envelope a Seq that is strictly greater than every earlier Seq in the same Mailbox.
4. THE Relay SHALL keep the Seq counter of a Mailbox even after the Mailbox has expired, so that a Seq is never used twice in the same Mailbox.
5. WHEN a send or a poll is valid, THE Relay SHALL record `from` or `device` as a Known_Device of the room.
6. WHEN a send is stored, THE send function SHALL return status 200 with the body `{ "ok": true }`.
7. WHEN `to` is `*` and the room has no other Known_Device, THE send function SHALL return status 200 and store nothing.
### Requirement 4: Mailbox limits
**User Story:** As the owner of the relay, I want each mailbox to stay small and to expire, so that data does not pile up or stay for long.
#### Acceptance criteria
1. THE Relay SHALL keep at most 200 envelopes in one Mailbox.
2. WHEN an append would make a Mailbox hold more than 200 envelopes, THE Relay SHALL drop the oldest envelopes first and keep the newest 200.
3. THE Relay SHALL expire a Mailbox 24 hours after its last write.
4. A poll SHALL NOT change the expiry of a Mailbox.
5. THE Relay SHALL forget a Known_Device 24 hours after its last send or poll.
### Requirement 5: Polling
**User Story:** As a receiver, I want to ask for everything new in my mailbox, so that I get each alert and can ask again safely.
#### Acceptance criteria
1. WHEN a valid poll arrives, THE poll function SHALL return status 200 with the body `{ "envelopes": [{ "seq": <number>, "envelope": <Envelope> }], "cursor": <number> }`.
2. THE poll function SHALL return only envelopes with a Seq greater than `since`.
3. THE poll function SHALL return the envelopes in order of Seq, lowest first.
4. THE poll function SHALL return a `cursor` equal to the highest Seq it returned, or equal to `since` when it returned none.
5. WHEN `since` is missing, THE poll function SHALL use 0.
6. IF `since` is present and is not a whole number from 0 up to 9007199254740991, THEN THE poll function SHALL return status 400 with the error code `BAD_SINCE`.
7. A poll SHALL NOT remove any envelope from a Mailbox.
8. Two polls with the same `since` and no new writes in between SHALL return the same body.
### Requirement 6: Rate limit
**User Story:** As the owner of the relay, I want a limit on sends, so that one room cannot flood the relay.
#### Acceptance criteria
1. THE Rate_Limiter SHALL allow at most 60 valid sends per room in one clock minute.
2. IF a valid send would be the 61st or later in that minute for its room, THEN THE send function SHALL return status 429 with the error code `RATE_LIMITED`, a `Retry-After` header in seconds, and SHALL store nothing.
3. THE Rate_Limiter SHALL count each room on its own.
4. THE Rate_Limiter SHALL count only sends that passed validation.
5. THE limit SHALL be a setting of the handler, with 60 as its default value, so that tests can change it.
6. Polls SHALL NOT be limited by this limit.
### Requirement 7: Store interface and implementations
**User Story:** As a developer, I want one store interface with a memory version and an Upstash version, so that I can test without a network and run in production with Redis.
#### Acceptance criteria
1. THE `src/relay` module SHALL define a `Store` interface with the methods `append`, `readSince`, `listDevices` and `touch`.
2. THE `src/relay` module SHALL provide an in-memory implementation of `Store` and `Rate_Limiter` for tests and local development.
3. THE `src/relay` module SHALL provide an Upstash Redis REST adapter that implements `Store` and `Rate_Limiter`.
4. THE Upstash adapter SHALL read the URL from the environment variable `UPSTASH_REDIS_REST_URL` and the token from `UPSTASH_REDIS_REST_TOKEN`.
5. THE Upstash adapter SHALL call Redis only with `fetch`, and SHALL send each command as a JSON array in the request body.
6. WHEN both environment variables are set, THE functions in `api/` SHALL use the Upstash adapter. WHEN either is missing, they SHALL use the in-memory store.
7. THE Store methods SHALL take the current time as an argument. THE code in `src/relay` SHALL NOT read the clock.
8. IF the store fails, THEN THE functions SHALL return status 503 with the error code `STORE_FAILED` and SHALL NOT include the cause in the response.
### Requirement 8: No keys in the repository
**User Story:** As the owner of the repository, I want no secrets in it, so that the keys stay private.
#### Acceptance criteria
1. THE repository SHALL NOT contain the value of any Upstash URL or token.
2. THE repository SHALL contain a file `.env.example` that lists `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` with empty values.
3. THE file `.gitignore` SHALL ignore `.env` and SHALL NOT ignore `.env.example`.
4. THE client code SHALL NOT read either environment variable.
### Requirement 9: Sending from the device
**User Story:** As a sender, I want Pulse to count an alert as sent only when the relay has it, so that "Sent" is always true.
#### Acceptance criteria
1. THE RelayTransport SHALL post each envelope to `/api/send` as JSON with `room`, `from`, `to` and `envelope`.
2. THE RelayTransport SHALL set `to` to the recipient of a `MESSAGE` envelope, and to `*` for a `STATUS` or `HELLO` envelope.
3. THE RelayTransport SHALL set `from` to the current device name.
4. WHEN the response status is 200 to 299, THE RelayTransport SHALL report `{ ok: true }` for that send.
5. IF the network call fails, the response status is not 200 to 299, or the transport is offline, THEN THE RelayTransport SHALL report `{ ok: false }`.
6. WHILE the transport is offline, THE RelayTransport SHALL NOT make any network call.
7. THE `Transport.send` result type SHALL allow a promise of `{ ok }` as well as a plain `{ ok }`, so that the runner can wait for the response before it moves a message from queued to sent.
8. THE existing `BroadcastTransport` and the existing fake transports SHALL keep working with no change.
### Requirement 10: Polling from the device
**User Story:** As a receiver, I want Pulse to check for new alerts by itself when I have a connection, so that alerts reach me without a tap.
#### Acceptance criteria
1. WHILE the transport is online and the device name is known, THE RelayTransport SHALL poll `/api/poll` every 3 seconds, sending its Room_Code, device name and Cursor.
2. WHEN a poll succeeds, THE RelayTransport SHALL pass each returned envelope to the receive handler in Seq order, and then move its Cursor to the returned cursor.
3. WHILE the transport is offline, THE RelayTransport SHALL NOT poll and SHALL NOT send.
4. WHEN the transport goes from offline to online, THE RelayTransport SHALL poll at once, and then every 3 seconds.
5. WHEN the transport goes offline, THE RelayTransport SHALL stop the timer, and SHALL ignore the result of any poll still in progress.
6. WHILE a poll is in progress, THE RelayTransport SHALL NOT start another.
7. IF a poll fails, THEN THE RelayTransport SHALL ignore the failure and try again at the next time.
8. THE RelayTransport SHALL take the clock, the timer and `fetch` as arguments, so that tests can control them.
### Requirement 11: Cursor persistence
**User Story:** As a receiver, I want Pulse to remember where it was after a reload, so that old alerts are not delivered again.
#### Acceptance criteria
1. THE RelayTransport SHALL save its Cursor to storage after it has handled a poll result.
2. THE Cursor SHALL be saved per Room_Code and device name.
3. WHEN the transport starts, THE RelayTransport SHALL load the saved Cursor before its first poll.
4. WHEN the Cursor is loaded after a reload, THE RelayTransport SHALL NOT deliver an envelope with a Seq at or below it.
5. IF the Cursor cannot be loaded, THEN THE RelayTransport SHALL start from 0. A duplicate that follows is safe because receive is idempotent.
6. IF the Cursor cannot be saved, THEN THE RelayTransport SHALL keep working with the Cursor in memory.
### Requirement 12: Room code in Settings and first run, and transport choice
**User Story:** As a user, I want to enter or create a room code, so that my device and my colleague's device share a room.
#### Acceptance criteria
1. THE Settings screen SHALL show a labelled Room code field, a "Generate" button and a "Save" button.
2. WHEN the user taps "Generate", THE UI SHALL fill the field with a random 8-character code from `a-z` and `0-9`.
3. THE code SHALL come from a function in the Clock_Module (`src/ui/clock.ts`). No other file in `src/ui` SHALL use `Math.random`.
4. THE first-run screen SHALL show the same Room code field and "Generate" button, as an optional field.
5. THE UI SHALL trim the Room_Code and change it to lower case before it checks and saves it.
6. WHEN the saved Room_Code is not empty, THE app SHALL use RelayTransport. WHEN it is empty, THE app SHALL use the existing BroadcastChannel transport.
7. A change SHALL take effect only after the user taps "Save" (or "Continue" on first run).
8. WHEN the user taps "Save", THE UI SHALL show a plain-language message that says what changed.
9. IF the Room_Code is not empty and not valid, THEN THE UI SHALL save nothing and SHALL show "Room codes are 6 to 32 letters, numbers or dashes."
10. IF the Room_Code cannot be saved, THEN THE UI SHALL keep the old transport and SHALL show a plain sentence that says it could not be saved and that the user can try again.
11. THE Room_Code SHALL be saved in the same per-tab database as the device name.
12. WHEN the transport changes, THE app SHALL switch without losing any message in the outbox, sent or inbox lists.
13. WHILE a Room_Code is saved, THE UI SHALL NOT say that the link works only between tabs on one device.
14. THE new controls SHALL meet `design-pulse.md`: 44 by 44 px targets, a visible focus ring, text labels, and only text and background pairs that are in `PAIR_LIST`.
### Requirement 13: Warning about shared relay
**User Story:** As a user, I want to know that alerts pass through a shared service, so that I do not send private information.
#### Acceptance criteria
1. THE Settings screen SHALL show the Plain_Warning exactly as written in the Glossary.
2. THE Settings screen SHALL show the Plain_Warning whether or not a Room_Code is saved.
3. THE first-run screen SHALL show the Plain_Warning next to the Room code field.
### Requirement 14: README
**User Story:** As a reader of the repository, I want the README to say what the relay does and does not do, so that nobody expects more than Pulse delivers.
#### Acceptance criteria
1. THE README SHALL explain what a room code is and how to share it.
2. THE README SHALL say that alerts stay on the relay for up to 24 hours.
3. THE README SHALL say that the relay needs an internet connection.
4. THE README SHALL say that alerts are queued offline and delivered when the connection returns.
5. THE README SHALL NOT say that Pulse works with no connection at all.
6. THE README SHALL say that Pulse is not a replacement for emergency services.
7. THE README SHALL explain how to set the two Upstash environment variables on Vercel and how to run without them for local development.
8. THE README SHALL update its statements that Pulse has no server, so that they are true for the relay.
