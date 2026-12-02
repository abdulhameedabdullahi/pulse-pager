<img src="public/favicon.svg" alt="Pulse pager icon" width="64" height="64" align="right"/>

# Pulse — Pager 2.0

**The alert that gets through.**

Pulse is a retro-style pager for unreliable networks. Send short, priority-labelled messages between browser tabs. Messages queue while you are offline and deliver when signal returns. Everything runs in the browser — no server, no backend, no AI.

> **Simulation note:** Pulse uses the browser's `BroadcastChannel` API to pass messages between tabs on the same device. It is a browser simulation, not a real network or radio system. It is not a replacement for emergency services or clinical communication systems.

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
- **BroadcastChannel** transport between tabs
- **vite-plugin-pwa** for installable PWA support
- **vitest + Testing Library + fast-check** for property-based tests
- System monospace font stack — no CDN, no network fonts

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
