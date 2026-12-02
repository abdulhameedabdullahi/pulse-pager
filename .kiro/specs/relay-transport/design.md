# Design Document
## Feature: relay-transport
## Overview
This feature adds an internet relay so two Pulse devices on different machines can exchange alerts. It is additive. The pure domain (`src/domain`), the sync engine (`src/sync`) and `BroadcastTransport` are not touched.

```
api/send.ts, api/poll.ts   thin Vercel wrappers (Web Request/Response)
api/_store.ts              picks Upstash or in-memory from env (not routed by Vercel)
src/relay/
  validate.ts              pure: room, device, envelope, since
  store.ts                 Store and RateLimiter interfaces, shared types
  memoryStore.ts           in-memory Store + RateLimiter
  upstashStore.ts          Upstash REST adapter (fetch only)
  handlers.ts              handleSend, handlePoll: Request in, Response out
  index.ts                 public exports
src/transport/
  relay.ts                 RelayTransport (new)
  switchable.ts            SwitchableTransport (new): swaps the inner transport
src/storage/
  relaySettings.ts         save/load room code and cursor (new)
src/ui/
  relayConfig.ts           Relay_Config type, context and hook (new)
  screens/Settings.tsx     Room code field, Generate, Save, warning (edited)
  components/FirstRun.tsx  optional Room code field (edited)
  clock.ts                 adds newRoomCode() (edited)
```

```mermaid
flowchart LR
  A[Device A: runner + RelayTransport] -->|POST /api/send| S[send handler]
  S --> V[validate]
  S --> L[Rate_Limiter]
  S --> ST[(Store)]
  B[Device B: RelayTransport] -->|GET /api/poll every 3 s| P[poll handler]
  P --> ST
  P -->|envelopes + cursor| B
  B -->|onReceive| R[runner -> sync engine]
```

## Conflicts with existing steering and how this spec handles them
These need the user's attention. The spec does not edit steering files.
1. **`product.md` and `tech.md` say "No backend".** The relay is a backend. This spec follows the request. It keeps the rest of the rules: no accounts, no AI, no keys in the repo. Recommended follow-up: update the "What it is not" and "Stack" lines to say "no accounts; the only server is the stateless relay in `api/`". The README task updates the README only.
2. **`product.md` says the demo transport is simulated between tabs.** That stays true when no room code is saved. When a room code is saved, the text that says "works between tabs on one device" (`SIMULATION_NOTE`, `PHRASES.demoLink`) is wrong, so the UI hides it (Requirement 12.13).
3. **`Transport.send` is synchronous** (`{ ok }`), and the runner turns that into `SEND_RESULT` at once. A relay call is asynchronous, and Requirement 9.4 says `ok: true` only after a 2xx. Returning `{ ok: true }` before the response would show "Sent" for something the relay may never have received. That breaks the honesty rule in `product.md`. The fix is a small, backward-compatible change in `src/transport` (not in the forbidden list): `send` may return `{ ok } | Promise<{ ok }>`, and `createRunner` waits for a promise before it dispatches `SEND_RESULT` (a rejected promise counts as `ok: false`). A plain object takes the same path as today. `BroadcastTransport`, `FakeTransport` and every existing runner test are unchanged.
4. **`.gitignore` has `.env.*`**, which also ignores `.env.example`. Task 13 adds `!.env.example`. `.env` is already ignored.
5. **The settings file is `src/ui/screens/Settings.tsx`.** There is no `src/ui/settings` folder. The request's "small additions in src/ui/settings" is read as that screen.
6. **`tsconfig.json` includes only `src` and `vite.config.ts`.** Task 1 adds `api` to `include` so `api/*.ts` is type-checked. The vitest `include` stays `src/**`, so handler tests live in `src/relay` and are never deployed as functions.

## Design decisions
**Handlers are plain functions.** `handleSend(request, deps)` and `handlePoll(request, deps)` take a Web `Request` and return a Web `Response`. `deps` is `{ store, limiter, now, limit? }`. `api/send.ts` and `api/poll.ts` only build `deps` (real clock, `getBackend()`) and call them with `export async function POST(request)` and `export async function GET(request)`. This keeps the code under test identical to the code that runs on Vercel, and it needs no `@vercel/node` dependency. Handler tests use `// @vitest-environment node` so `Request` and `Response` exist.

**Validation is one pure module.** `validate.ts` exports `validateRoom`, `validateDevice`, `validateRecipient`, `validateEnvelope` and `validateSince`. Each returns `{ ok: true, value } | { ok: false, error }` with a code from `BAD_ROOM | BAD_DEVICE | BAD_ENVELOPE | ENVELOPE_TOO_LARGE | BAD_SINCE`. It reads no clock, no env and no DOM. Both handlers and the UI use `validateRoom` and `validateDevice`, so the client and the server cannot disagree. It may import `STATUS_ORDER` and the types from `src/domain`.

**Device name rule.** The name is trimmed first, and the trimmed value is checked and stored (Requirement 1.2, 1.7). `*` is rejected as a device name so it cannot be a mailbox. This closes a gap in the request: `to: "*"` would otherwise be ambiguous with a device called `*`.

**Envelope check.** `validateEnvelope(value)` checks the shape by kind and returns a rebuilt copy that holds only the known fields. The size check runs on `JSON.stringify` of the received value, measured with `TextEncoder` as UTF-8 bytes (≤ 4096). The unknown-kind and wrong-type cases return `BAD_ENVELOPE`. Only a well-formed envelope that is too big returns `ENVELOPE_TOO_LARGE`. The order is: shape first, then size. It does not re-check the 140-character body rule, because the relay moves envelopes and does not own message rules. The 4096-byte limit bounds the body anyway.

**Store interface.** All methods are async because the Upstash adapter uses `fetch`.
```ts
interface StoredEnvelope { readonly seq: number; readonly envelope: Envelope }
interface Store {
  append(room: string, device: string, envelope: Envelope, now: number): Promise<number>; // returns seq
  readSince(room: string, device: string, since: number, now: number): Promise<StoredEnvelope[]>;
  listDevices(room: string, now: number): Promise<string[]>;
  touch(room: string, device: string, now: number): Promise<void>;
}
interface RateLimiter {
  hit(room: string, now: number, limit: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
}
```
The request names four Store methods. Rate limiting needs a counter, so it is a separate `RateLimiter` interface that both implementations also provide. `getBackend()` returns `{ store, limiter }`.

**Sequence numbers.** Seq starts at 1 for each mailbox. The counter lives apart from the mailbox and outlives it (7 days after the last write), so a Seq is never reused after the mailbox expires (Requirement 3.4). The in-memory store keeps the counter forever. Known limit: if a device is away more than 7 days, its saved Cursor may be higher than the new Seq values, and it would skip new alerts until they pass it. That is only possible after the alerts were already expired. See Risks.

**Expiry in memory.** A mailbox whose last write is 24 hours or more before `now` reads as empty. The same rule applies to devices. Expiry is checked on read and write, with no timers.

**Rate limit.** A fixed window per room, keyed by `floor(now / 60000)`. `hit` counts, and allows when the count is at most `limit`. `retryAfterSec` is the time to the end of the window, rounded up. Fixed windows can allow up to 120 sends across a window edge. That is accepted for abuse protection. Only sends that passed validation are counted, so a bad request never uses the quota. The handler order is: parse, validate, hit limiter, list devices, append.

**Upstash adapter.** `createUpstashBackend({ url, token, fetch? })` posts one JSON array per command to the REST base URL (`["EVAL", ...]`), or a list of commands to `/pipeline`. Room and device never go into the URL path. They go into key names and arguments inside the JSON body. Keys are:
- `pulse:{room}:mb:{device}`: sorted set of mailbox entries. Score is Seq. Member is `"{seq}:{json}"`, so two identical envelopes stay two entries.
- `pulse:{room}:seq:{device}`: counter, 7-day expiry.
- `pulse:{room}:dev`: hash of device to last-seen time, 24-hour expiry refreshed on each touch. Devices not seen for 24 hours are skipped on read.
- `pulse:{room}:rl:{minute}`: counter, 120-second expiry.
Room has no `:`, and device is the last segment of its keys, so two different (room, device) pairs never share a key.

`append` is one `EVAL` so the Seq and the write cannot be split: `seq = INCR seqKey; EXPIRE seqKey 604800; ZADD boxKey seq member; ZREMRANGEBYRANK boxKey 0 -201; EXPIRE boxKey 86400; return seq`. `readSince` is `ZRANGEBYSCORE boxKey (since +inf LIMIT 0 200`. The adapter reads the URL and token from `process.env` only inside `api/_store.ts`. The adapter itself takes them as arguments, so tests pass fakes. Any non-2xx response or `error` field from Upstash throws, and the handler turns that into 503 `STORE_FAILED`.

**In local development.** With no env variables, `api/_store.ts` returns a module-level in-memory backend. On Vercel each warm instance has its own memory, so this is only for one local process (`vercel dev`) and for tests. The README says so. `npm run dev` (plain Vite) does not serve `api/`. Use `vercel dev` for the relay.

**Responses.** Every response is JSON with `Cache-Control: no-store`. Errors are `{ "error": CODE }` only, so no cause leaks. Status codes: 200, 400, 405 (`METHOD_NOT_ALLOWED`, from the wrapper when the method is wrong), 429, 503. Nothing is logged with room codes, because the room code is the only thing that keeps a room private.

**Which device gets a STATUS or HELLO.** `Transport.send(envelope)` receives only the envelope. A `MESSAGE` has `message.to`. A `STATUS` has no recipient field, and a `HELLO` is for everyone. `RelayTransport` sends `STATUS` and `HELLO` with `to: "*"`. Devices that did not send the original message ignore a `STATUS` for an unknown id (`step` returns the same state), and they ignore a `HELLO` unless they hold messages for that device. The cost is a few extra writes in a small room. It needs no change to `src/sync`.

**RelayTransport.**
```ts
interface RelayTransportOptions {
  room: string;
  getDevice: () => string;               // "" until first run is done
  cursors: CursorStore;                   // load(): Promise<number>; save(n): Promise<void>
  fetch?: typeof fetch;                   // default globalThis.fetch
  pollMs?: number;                        // default 3000
  setInterval?: typeof setInterval; clearInterval?: typeof clearInterval;
}
```
State: `online`, `handler`, `cursor` (null until loaded), `timer`, `polling`, `epoch`.
- `send(envelope)` returns `{ ok: false }` at once when offline or the device name is empty. Otherwise it returns a promise: POST `/api/send`, then `{ ok: res.status >= 200 && res.status < 300 }`. Any throw gives `{ ok: false }`. It does not retry. The engine's backoff retries (1 s up to 60 s).
- `setOnline(true)` bumps `epoch`, runs `pollOnce()` at once and starts the timer. `setOnline(false)` bumps `epoch` and clears the timer.
- `pollOnce()` returns at once if offline, if a poll is running, or if the device name is empty. It loads the cursor on first use. It fetches `/api/poll?room=&device=&since=` with `encodeURIComponent`. It captures `epoch` before the request and drops the result if `epoch` changed or the transport is offline. Otherwise it calls the handler for each envelope in order, then sets and saves the cursor. A handler that throws stops the loop before the cursor moves, so those envelopes come again (at-least-once, and receive is idempotent).
- The cursor is saved after handling the batch. If the page closes between handling and saving, some envelopes come again, which is safe.
- `isOnline()` returns the flag set by `setOnline`. Pulse's online state is the airplane switch. The real network shows up as a failed call.

**Switching transport.** `SwitchableTransport` implements `Transport` and holds one inner transport. `use(next)` calls `old.setOnline(false)`, re-registers the saved handler on `next`, and calls `next.setOnline(current)` so a new RelayTransport polls at once when the device is online. The store and runner keep the same object, so no `src/ui/store.ts` logic changes. `selectTransport(room, deps)` returns a cached `BroadcastTransport` for an empty room and a new `RelayTransport` otherwise. The BroadcastChannel instance is created once and reused when the user goes back to it. The one-line addition in `store.ts` is an optional `relay?: Relay_Config` field on `Services`.

**Relay_Config.**
```ts
interface RelayConfig {
  getRoom(): string;
  saveRoom(input: string): Promise<{ ok: true; message: string } | { ok: false; message: string }>;
}
```
`saveRoom` trims and lowercases, accepts `""` or a valid Room_Code, writes the `room` record to the per-tab database, calls `switchable.use(...)` only after the write succeeds, and returns a plain message:
- Room set: "Saved. Pulse now sends through room {code}."
- Room empty: "Saved. Pulse now uses the demo link between tabs."
- Invalid: "Room codes are 6 to 32 letters, numbers or dashes."
- Write failed: "We could not save the room code. Try again."
`App.buildServices` reads the saved room from the database, builds the `SwitchableTransport` with the right inner transport, and returns `relay` in `Services`. `App` provides it through `RelayContext`. When `services.relay` is missing (existing tests), Settings and first run do not render the room field, and nothing else changes. The Plain_Warning always renders in Settings.

**Storage.** `src/storage/relaySettings.ts` stores two kinds of record in the existing `settings` object store: `{ name: "room", value: string }` and `{ name: "relayCursor:{room}:{device}", value: number }`. It adds both shapes to the `SettingRecord` union in `src/storage/db.ts` (a type-only change; `loadState` already ignores setting names it does not know, and the database version stays 1). The cursor name includes room and device, so changing room starts at 0.

**Room code.** `newRoomCode()` is added to `src/ui/clock.ts`, the only file in `src/ui` allowed to use `Math.random`. It returns 8 characters from `a-z0-9`. It uses `crypto.getRandomValues` when present and drops bytes of 252 or more to avoid bias, with a `Math.random` fallback. `overrideClock` gets an optional `roomCode` so UI tests are fixed. The `shell.test.ts` scan still passes. Eight characters from 36 is about 41 bits. That is enough to avoid accidental clashes. It is not strong secrecy, and the Plain_Warning says so.

**Plain language.** Fixed phrases stay as they are. New text avoids "sync", "payload" and "offline mode". The warning wording is fixed by the request. The word "relay" appears only there and in the README, because the request requires it. New buttons are "Generate" and "Save". New text uses only the `lcd`, `muted` and `alert` colours on `night`, so no new pair is needed in `PAIR_LIST`. If an implementation task adds a pair, it adds it to `PAIR_LIST` first.

## Error handling summary
| Case | Result |
|---|---|
| Bad room, device or recipient | 400 `BAD_ROOM` / `BAD_DEVICE`, nothing stored |
| Not JSON or not an object | 400 `BAD_JSON` |
| Bad envelope shape | 400 `BAD_ENVELOPE` |
| Envelope over 4096 bytes | 400 `ENVELOPE_TOO_LARGE` |
| Bad `since` | 400 `BAD_SINCE` |
| 61st valid send in a minute | 429 `RATE_LIMITED` + `Retry-After` |
| Wrong method | 405 `METHOD_NOT_ALLOWED` |
| Store or Redis failure | 503 `STORE_FAILED` |
| Client: offline, network error, non-2xx | `send` gives `{ ok: false }`; the engine retries |
| Client: poll fails | ignored; next 3-second turn |

## Correctness properties
Each property runs at least 100 times (the global setting in `src/test-utils/setup.ts`). Generators go in `src/test-utils/relayArbitraries.ts`.

**R1 Validation (Requirements 1, 2).** For random strings for room and device, random JSON values for the envelope, and envelopes padded to sizes around 4096 bytes: `validateRoom` accepts exactly when the string matches `^[a-z0-9-]{6,32}$`. `validateDevice` accepts exactly when the trimmed string has 1 to 20 characters, no control character and is not `*`. `validateEnvelope` accepts exactly when an independent reference check says the shape is right and the UTF-8 size is at most 4096. In the handler, every rejected input returns 400 and leaves the store unchanged.

**R2 Ordering (Requirement 3).** For any sequence of valid sends to named devices and to `*`, the Seq values written to each mailbox are strictly increasing, and `readSince(.., 0)` returns them in that order.

**R3 No duplicates in a poll window (Requirement 5).** For any writes and any `since`, every returned Seq is greater than `since`. Polling again with the returned cursor returns no envelope with Seq at or below that cursor, and returns exactly the writes made after the first poll. Polling never changes the mailbox (poll twice, same result).

**R4 Caps (Requirement 4).** For any number of appends to one mailbox, it never holds more than 200 envelopes, and the ones it holds are the newest ones, in order. An append after 24 hours leaves only the new envelope, and its Seq is still higher than every earlier Seq.

**R5 End to end (Requirements 3, 9, 10).** Two `createRunner` engines, each with a `RelayTransport` whose `fetch` calls the real handlers over one in-memory backend. A generated schedule injects failed sends (network error and 5xx), dropped polls and airplane-mode toggles on both devices, with messages created at random points. Fake timers drive the 1 s tick and the 3 s poll. After the schedule, both devices go online, failures stop, and time advances until the system settles. Then every message sent by A appears exactly once in B's inbox, and A shows each message as delivered (B never reads or acknowledges in this test). The handler limit is raised in this test so the failure types are only the injected ones. A separate example test shows a 429 recovery.

**R6 Cursor persistence (Requirement 11).** For any history of writes and polls, saving the cursor, building a new `RelayTransport` on the same storage (a reload) and polling returns no envelope that the first one already passed to its handler.

Example tests (not property tests) cover the handlers (200, 400, 429, 503), the Upstash adapter command shapes with a fake `fetch`, the runner's async result, `RelayTransport` offline behaviour, `SwitchableTransport`, and the Settings and first-run screens.

## Testing notes
- Handler tests: `// @vitest-environment node`, in `src/relay/handlers.test.ts`.
- R5 uses `vi.useFakeTimers()`. `createRunner` and `RelayTransport` get their clock and timers from the same fake source.
- Storage tests use `fake-indexeddb` as in the existing storage tests.
- The `src/relay` purity check: no file there (except `upstashStore.ts` for `fetch`) mentions `Date.now`, `new Date(`, `Math.random`, `window`, `document`, `process.env` or timers. `api/_store.ts` is the only place that reads `process.env`.
- Run `npm run typecheck` and the full `npm test` after every task. The domain-tests hook still runs and must stay green, because `src/domain` is not edited.

## Risks
- **Resends use the quota.** The engine re-sends messages in `sent` status on a backoff of up to 60 seconds until they show delivered. Many open messages plus a 60-per-minute room limit can cause 429s. The engine's backoff handles it, and `RelayTransport` reports `ok: false`. No change is made in this spec.
- **Cursor ahead of a reset counter.** Described under Sequence numbers. Accepted for a 7-day window.
- **Fixed-window limit** allows a burst across a minute edge. Accepted.
- **In-memory backend on Vercel** is per instance. Messages could be missed if it were used in production. The README says to set the Upstash variables.
- **Room code is a shared secret with about 41 bits.** Anyone with the code can read and write the room. The Plain_Warning and the README say not to send private information.
