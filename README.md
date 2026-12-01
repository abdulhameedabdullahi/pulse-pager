# Pulse (pulse-pager)

Pulse is "Pager 2.0": a modern take on the 1990s pager for places where the network is unreliable, such as a clinic worker alerting an on-call colleague. You send short alerts marked routine, urgent or emergency. If there is no signal, the alert waits in a queue and is sent when you are back online, and the sender can see whether it is queued, sent, delivered, read or acknowledged. Pulse needs some connection to deliver a message and is not a replacement for emergency services. The demo runs in two browser tabs that talk through a simulated transport, and each tab has an airplane-mode switch.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check, then build the app into `dist/` |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run all tests once with Vitest |
