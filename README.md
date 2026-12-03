<img src="public/favicon.svg" alt="Pulse pager icon" width="64" height="64" align="right"/>

# Pulse — Pager 2.0

**The alert that gets through.**

Pulse is a retro-style pager for unreliable networks. Send short, priority-labelled messages between browser tabs. Messages queue while you are offline and deliver when signal returns. Pulse has two ways to pass messages:

- **Demo link (no room code):** tabs on the same device talk to each other in the browser. No server is used.
- **Relay (with a room code):** alerts pass through a small shared relay on the internet, so two devices can reach each other. See [Relay](#relay).

There are no accounts and no AI.

> **Simulation note:** Without a room code, Pulse uses the browser's `BroadcastChannel` API to pass messages between tabs on the same device. It is a browser simulation, not a real network or radio system.
>
> **Pulse is not a replacement for emergency services.** In an emergency, call them. Pulse needs some connection to send an alert. Without one, the alert waits on the device.

---

<!-- SCREENSHOT PLACEHOLDER
     Replace with: ![App screenshot](docs/screenshot.png)
     To record: npm run dev, open two tabs, send a message between them.
-->

---

## Priority levels

| Level | Colour | Meaning |
|-------|--------|---------|
| Routine | LCD green | Non-urgent information |
| Urgent | Amber | Needs attention soon |
| Emergency | Alert red | Immediate action required — always colour + icon + word |

## Status flow

`queued` → `sent` → `delivered` → `read` → `acknowledged`

---

## Relay

The relay lets two devices on different machines exchange alerts. It needs an internet connection. Alerts are queued offline and delivered when the connection returns. While there is no connection, the alert shows "Waiting for signal" and is "Sent when you are back online".

> **Do not send private information.** Alerts pass through a shared relay and stay there for up to 24 hours.

> **Pulse is not a replacement for emergency services.**

### Use a room code on two devices

A room code is a shared name. Devices with the same room code can alert each other.

1. On the first device, open Settings (or the first screen). Tap **Generate**, then **Save**.
2. Tell the code to your colleague. Use a phone call or a message. Anyone with the code can join the room, so share it only with people you trust.
3. On the second device, type the same code and tap **Save**.
4. Give each device a different name.

A code is 6 to 32 letters, numbers or dashes. Letters are lower case. To go back to the demo link, clear the code and tap **Save**.

### What the relay keeps

- Each device has its own mailbox in the room.
- A mailbox holds up to 200 alerts. When it is full, the oldest are dropped.
- A mailbox is cleared 24 hours after its last new alert.
- A device is forgotten by the room 24 hours after it last sent or checked.
- Each alert is at most 4096 bytes.
- Each room can send 60 alerts per minute. Past that, the device keeps the alert waiting and tries again.

### Set up on Vercel

The relay is two Vercel functions in `api/` (`send` and `poll`). They keep data in Upstash Redis or Vercel KV.

1. Create a database — either [Upstash Redis](https://upstash.com) or Vercel KV.
2. In your Vercel project, open Settings → Environment Variables. Add **one** of these pairs:
   - **Upstash:** `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`
   - **Vercel KV:** `KV_REST_API_URL` and `KV_REST_API_TOKEN`
3. If both pairs are present, the Upstash pair takes priority. Never commit credentials to the repository.
4. Deploy.

`.env.example` lists all four names with empty values. For local use, copy it to `.env.local` and fill in one pair. `.env` files are ignored by git.

### Run locally without Upstash

```bash
npx vercel dev
```

With no variables set, the relay keeps alerts in memory in that one process. They are lost when it stops. This is for development only.

---

## Scripts

```bash
npm run dev        # Start development server (http://localhost:5173)
npm run build      # Type-check then build to dist/
npm run typecheck  # TypeScript strict-mode check
npm test           # Vitest unit + property tests (fast-check, 100 runs)
npm run gen-icons  # Regenerate PNG icons from SVG via sharp (devDep)
```

## Stack

- **React 18 + TypeScript** (strict mode) · **Vite** build
- **IndexedDB** (via idb) for offline message persistence
- **BroadcastChannel** transport between tabs (demo link)
- **Vercel functions + Upstash Redis** relay between devices (optional, room code)
- **vite-plugin-pwa** for installable PWA support
- **vitest + Testing Library + fast-check** for property-based tests
- System monospace font stack — no CDN, no network fonts

## Escalation

An emergency alert that is delivered but not acknowledged within 2 minutes is marked **NOT ACKNOWLEDGED**. It is pinned to the top of the inbox and re-alerted every 2 minutes, up to 5 times. The sender sees **No answer yet** instead of "Delivered".

Once the receiver presses **Got it**, the alert is acknowledged and the marking clears on both sides.

### Demo switch

The Settings screen has a **Fast escalation (demo)** switch. When it is on, the timeout shortens to 10 seconds so you can see escalation without waiting 2 minutes. The switch is per-tab and per-session: you must turn it on again after a reload.

### Notes

- Re-alert counts are kept for the page session only. A reload resets them.
- Pulse is not a replacement for emergency services.

---

## Kiroween 2026 — Resurrection

Built for the Kiroween 2026 Hackathon in the **Resurrection** category: take an old idea (the 1990s pager) and build it with modern tools. The goal was to show that the pager's core value proposition — a small device that gets short alerts through unreliable networks — is still relevant today.

---

## Contrast ratios of final palette

WCAG AA minimum is 4.5 : 1 for normal text. All pairs below pass.

| Pair | Ratio |
|------|-------|
| `lcd on night` (main text) | 14.6 : 1 |
| `muted on night` (secondary text) | 6.9 : 1 |
| `alert on night` (emergency text) | 6.2 : 1 |
| `urgent on night` (urgent accent) | ~9.8 : 1 |
| `night on lcd` (selected buttons, nav active) | 14.6 : 1 |
| `night on alert` (emergency banner text) | 6.2 : 1 |
| `night on urgent` (urgent selected button) | ~9.8 : 1 |

---

## Built with Kiro

The following Kiro artefacts drove the design and implementation of this project.

**Steering** (always-on context for every task):

- `.kiro/steering/product.md` — product goals and non-goals
- `.kiro/steering/tech.md` — stack constraints and coding rules
- `.kiro/steering/message-rules.md` — the five status rules every message follows
- `.kiro/steering/plain-language.md` — writing guidelines for all UI text
- `.kiro/steering/design-pulse.md` — retro-LCD colour palette and layout tokens

**Specs** (requirements, design and task lists, one per feature):

- `.kiro/specs/message-rules/` — domain model: createMessage, advanceStatus, receive, orderInbox, drainOrder, nextRetryAt
- `.kiro/specs/offline-queue/` — sync engine, IndexedDB persistence, BroadcastChannel transport between tabs
- `.kiro/specs/pager-ui/` — retro LCD shell, screen components, PWA manifest, contrast tests
- `.kiro/specs/relay-transport/` — cross-device relay: Vercel API functions, Upstash Redis store, RelayTransport, room codes
- `.kiro/specs/escalation/` — emergency escalation: NOT ACKNOWLEDGED label, re-alert banner, "No answer yet" on the sent screen, demo switch

**Hooks** (automated checks after every file save):

- `.kiro/hooks/domain-tests.json` — runs the domain purity scan whenever a domain file changes

Each spec was implemented in the order its tasks.md lists. Tasks that are ticked were completed; tasks shown as `[~]` were in progress when the codebase was handed over.
