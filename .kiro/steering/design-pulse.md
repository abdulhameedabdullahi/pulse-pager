# Design: Pulse

The look is a pager: a dark case with a green LCD screen and a red alert light.

## Seed colours
| Token | Hex | Use |
|---|---|---|
| night | `#0d1210` | App background, text on LCD and alert |
| lcd | `#b6f2a0` | Main text on night, LCD screen panels |
| alert | `#ff5a4f` | Emergency marker and alert text on night |
| muted | `#8aa293` | Secondary text on night |

## Contrast
- Every text/background pair used in the UI is listed in a `PAIR_LIST`.
- A test checks every pair in `PAIR_LIST`. Text must have a contrast ratio of at least 4.5:1.
- Approximate ratios: lcd on night 14.6, muted on night 6.9, alert on night 6.2, night on alert 6.2.
- alert on lcd (about 2.4) and muted on lcd fail. Do not use them for text.
- Add a pair to `PAIR_LIST` before using it.

## Emergency
- Emergency is shown with colour AND an icon AND text. Never colour only.
- Urgent and routine also carry a text label.

## Touch and layout
- Touch targets are at least 44px by 44px.
- Statuses are shown as text, not only icons.
- Visible keyboard focus on every interactive element.
