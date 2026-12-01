# Product: Pulse

Pulse is "Pager 2.0": a modern version of the 1990s pager.

## What it is
- Short text alerts, each with a priority: routine, urgent or emergency.
- An offline queue. If there is no signal, alerts wait on the device and are sent when the connection returns.
- Delivery status the sender can see: queued, sent, delivered, read, acknowledged.
- Built for unreliable networks, for example a clinic worker alerting an on-call colleague.
- The demo transport is simulated between two browser tabs. Each tab is a device with its own airplane-mode switch.

## What it is not
- Pulse never claims to work with zero connectivity. A message needs some connection to leave the device. Until then it is queued, and the UI says so.
- Pulse is not a replacement for emergency services. It must never suggest it can be used instead of calling them.
- No chat, media, groups or long messages. Alerts are short.
- No backend, accounts or AI features. No API keys anywhere in the repo.

## Honesty rules for copy and features
- Show the real status. Never show "delivered" before delivery is confirmed.
- When offline, say the message is waiting. Do not imply it was sent.
