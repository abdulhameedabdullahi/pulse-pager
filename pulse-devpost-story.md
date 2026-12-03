# Pulse: Pager 2.0 — Devpost submission text

Edit the **[bracketed]** lines to match what actually shipped. Delete any line for something you did not ship.

---

## Project name (16 / 60)

```
Pulse: Pager 2.0
```

## Elevator pitch (42 / 60)

```
The 1990s pager, rebuilt for weak networks
```

Alternatives:
- `Priority alerts that queue offline and deliver on reconnect` (59)
- `The alert that gets through, even when your signal doesn't` (58, slightly overstates: it holds the alert and sends it when the signal returns)

---

## Inspiration

Pagers were never beaten. They were abandoned. Doctors, engineers and emergency crews relied on them because they were short, clear and dependable: you knew a message was urgent, and you knew it arrived.

Today most of us rely on chat apps that fail quietly on weak connections. You press send, nothing tells you whether it left your phone, and an emergency looks like every other message. In Nigeria, where data is expensive and networks drop, that is a daily problem.

For the Resurrection category I brought the pager back: the same simple idea, rebuilt for phones and for unreliable networks.

## What it does

Pulse is "Pager 2.0". You write a short alert (up to 140 characters) and mark it routine, urgent or emergency.

- If there is no signal, the alert waits in a queue on your phone and sends by itself when the connection returns.
- The recipient sees emergencies first, in a clear pager-style inbox that never relies on colour alone.
- The sender sees the real status in plain words: Waiting for signal, Sent, Delivered, Seen, Got it.
- The recipient taps "Got it" to acknowledge, and the sender sees it.
- **[Include if shipped:]** An emergency that nobody acknowledges within 2 minutes is marked NOT ACKNOWLEDGED, pinned to the top and re-alerts the recipient. Demo mode shortens this to 10 seconds.
- **[Include if shipped:]** Two phones join the same room code and exchange alerts through a small relay.
- It works as an installable app and loads offline.

Honest limits: Pulse queues alerts offline and delivers them when the connection returns. It does not work with no network at all, **[the demo link between browser tabs is a simulation,]** and it is not a replacement for emergency services.

## How we built it

Pulse was built in Kiro with spec-driven development. The domain rules came first, then the queue, then the interface.

- **Specs:** message-rules (validation, forward-only status, idempotent receive, inbox and send ordering, retry schedule), offline-queue (a pure sync engine, a transport interface, IndexedDB storage) and pager-ui (screens, accessibility, offline shell). **[Add relay-transport and escalation only if they were generated as specs in Kiro.]**
- **Steering files:** product, tech, message-rules, design-pulse and plain-language kept every spec consistent: a pure domain layer, plain words in the interface and tested colour contrast.
- **Agent hook:** a PostToolUse hook runs the domain tests after every edit.
- **Property-based testing:** fast-check checks the rules with at least 100 random runs each, including a model-based test of the sync engine, no-loss and idempotence checks, ordering checks and a purity scan that fails if the domain touches the clock, randomness or the DOM.

Stack: Vite, React, TypeScript (strict), Vitest, fast-check, idb with IndexedDB, and a PWA. The transport sits behind an interface, so the tab-to-tab demo link **[and the relay]** can be swapped without touching the rules.

## Challenges we ran into

- **Being honest about what a web app can do.** A web app cannot send messages with no network, so I designed Pulse around the real problem, which is weak and dropping connections, and built a queue with resend and delivery confirmation.
- **Making delivery safe.** Alerts can arrive twice or out of order, so every rule had to be idempotent and status could only move forward. **[Edit or delete this sentence: only say the property tests caught problems if they really did.]**
- **Time.** I built this as a third entry in the last days of the hackathon. On the final day Kiro was slow because of high demand, so I finished the last features with another AI coding assistant and kept the Kiro specs, steering and hook for the core. **[Delete if not true.]**
- **Designing the look.** I wanted it to feel like a small, reliable device: calm when quiet and impossible to miss in an emergency.

## Accomplishments that we're proud of

- A pure, fully tested rule layer where every guarantee (nothing lost, nothing duplicated, status never goes backward) is checked with property-based tests, not just examples.
- An interface where an emergency is never signalled by colour alone, with 44px touch targets and checked colour contrast.
- A clear, honest demo: one device goes into airplane mode, alerts wait, the connection returns and they arrive in priority order with confirmation back to the sender.
- **[Edit to match what you submit:]** Shipping three working apps in one hackathon with committed Kiro specs, steering and hooks.

## What we learned

- Writing the rules as exact requirements first makes the code almost mechanical, and property tests turn those requirements into checks that run hundreds of times.
- Idempotence solves a lot of network problems at once: if receiving twice is the same as receiving once, retries become safe.
- A dead technology often has the right idea. The pager's strength was simplicity and certainty, and that is what weak networks still need.
- Be exact about claims. Saying "queues offline and delivers when the connection returns" is more believable, and more useful, than promising to work without a network.

## What's next for Pulse: Pager 2.0

- A real transport for places with no internet: local Wi-Fi first, then Bluetooth.
- Groups and on-call rotations, so an unacknowledged emergency can pass to the next person.
- End-to-end encryption, so alerts do not sit readable on a relay.
- Native push notifications and a lock-screen alert.
- Pilots with a clinic or a community group in Nigeria to learn what they actually need.

---

## Final checks before pasting

- Delete every bracketed line for anything you did not ship. Judges can see your repo and your video.
- Replace the placeholders with your real live URL, repo URL and video link where Devpost asks for them.
