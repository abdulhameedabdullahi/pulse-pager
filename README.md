# Pulse (pulse-pager)

Pulse is "Pager 2.0": a modern take on the 1990s pager for places where the network is unreliable, such as a clinic worker alerting an on-call colleague. You send short alerts marked routine, urgent or emergency. If there is no signal, the alert waits in a queue and is sent when you are back online, and the sender can see whether it is queued, sent, delivered, read or acknowledged. Pulse needs some connection to deliver a message and is not a replacement for emergency services. The demo runs in two browser tabs that talk through a simulated transport, and each tab has an airplane-mode switch.

## About the demo link

The link between the two tabs uses BroadcastChannel. It is a simulation. It only joins browser tabs on one device. It is not a real network.

Each tab has an airplane-mode switch. When a tab is in airplane mode, its alerts show "Waiting for signal". They are "Sent when you are back online". Pulse needs some connection to send a message. It does not work with no connection at all.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check, then build the app into `dist/` |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run all tests once with Vitest |
