# Pulse — Brand identity

**Name:** Pulse  
**Full name:** Pulse: Pager 2.0  
**Tagline:** The alert that gets through.  
**Category:** Hackathon entry — Kiroween 2026, Resurrection.

---

## Concept

A pocket pager with a glowing LCD. Calm when quiet. Impossible to miss when urgent.  
Not a Mac look. Not candle or wood. A small, reliable device from a network field clinic.

---

## Colour palette

| Token   | Hex       | Contrast on `night` | Use                                   |
|---------|-----------|---------------------|---------------------------------------|
| `night` | `#0d1210` | —                   | App background; text on `lcd`, `alert`|
| `lcd`   | `#b6f2a0` | 14.6 : 1            | Main text; LCD panel fill on screens  |
| `alert` | `#ff5a4f` | 6.2 : 1             | Emergency only (colour + icon + word) |
| `muted` | `#8aa293` | 6.9 : 1             | Secondary text, timestamps, hints     |
| `urgent`| `#f5a623` | ~9.8 : 1            | Urgent priority accent                |

**Rules:**  
- Every text/background pair must be in `PAIR_LIST` in `src/ui/contrast.ts`.  
- `alert on lcd` (~2.4) and `muted on lcd` fail — never use those for text.  
- Emergency always uses colour **and** an icon **and** the word "EMERGENCY".

---

## Typography

```
ui-monospace, "SF Mono", Consolas, "Courier New", monospace
```

- Headings: uppercase, `letter-spacing: 0.08em`, slight text-shadow glow.  
- Body: standard case, high readability, no glow.  
- Numbers and status labels: tabular figures, monospace.

---

## Logo

A 16-grid pixel pager: dark device body, small LCD window with a heartbeat line,
antenna notch top-right. Built from `scripts/gen-icons.mjs` (reproducible).

**Outputs:** `public/favicon.svg`, `public/pwa-192.png`, `public/pwa-512.png`,
`public/pwa-512-maskable.png`, `public/apple-touch-icon.png`, `public/og-image.png`.

**Wordmark:** "PULSE" in the monospace stack, wide letter spacing.

---

## Voice and copy

- Short, plain sentences. One idea per sentence.  
- Everyday words. No jargon.  
- Never blame the user.

| Avoid                       | Say instead                            |
|-----------------------------|----------------------------------------|
| offline mode / no connectivity | Waiting for signal                 |
| queued for transmission     | Sent when you are back online          |
| ack / acknowledged          | Got it                                 |
| sync, payload, exception    | sending / message / plain explanation  |

---

## Do and don't

**Do:** calm dark LCD feel, monospace numbers, priority icons with text labels,
visible keyboard focus, touch targets ≥ 44 px.  
**Don't:** bright backgrounds, sans-serif body, colour-only priority, CDN fonts,
AI features, server calls, claims of zero-connectivity operation.
