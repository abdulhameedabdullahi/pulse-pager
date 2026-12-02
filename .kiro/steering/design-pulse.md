# Design: Pulse

The look is a pager: dark case, glowing LCD screen, red alert light. Calm when quiet.
Impossible to miss when urgent.

## Colour palette

| Token   | Hex       | Contrast on `night` | Use                               |
|---------|-----------|---------------------|-----------------------------------|
| night   | `#0d1210` | —                   | App background; text on lcd/alert |
| lcd     | `#b6f2a0` | 14.6 : 1            | Main text; LCD screen fills       |
| alert   | `#ff5a4f` | 6.2 : 1             | Emergency only (colour+icon+word) |
| muted   | `#8aa293` | 6.9 : 1             | Secondary text, timestamps, hints |
| urgent  | `#f5a623` | ~9.8 : 1            | Urgent priority accent            |

## Contrast rules

- Every text/background pair used in the UI must be in `PAIR_LIST` in `src/ui/contrast.ts`.
- A test checks every pair. Text must meet 4.5 : 1 minimum.
- `alert on lcd` (~2.4) and `muted on lcd` fail — never use those for text.

## Priority and emergency

- Emergency: colour **and** icon **and** the word "EMERGENCY". Never colour alone.
- Urgent and routine also carry a text label and icon.
- Priority rows use left-border colour accent as a secondary cue, never the only cue.

## Layout and accessibility

- Touch targets at least 44 × 44 px (use `--target: 44px`).
- Visible keyboard focus ring on every interactive element.
- Statuses always shown as text, not icons only.
- Full-width on narrow screens; centred pager-frame on screens ≥ 1024 px.
