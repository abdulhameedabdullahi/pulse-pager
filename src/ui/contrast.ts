/** Seed colours. These must equal the custom properties in styles/tokens.css. */
export const SEED = {
  night: "#0d1210",
  lcd: "#b6f2a0",
  alert: "#ff5a4f",
  muted: "#8aa293",
  urgent: "#f5a623",
} as const;

export interface Pair {
  readonly text: keyof typeof SEED;
  readonly background: keyof typeof SEED;
  readonly use: string;
}

/**
 * Every text/background pair the UI uses. Add a pair here before using it in CSS.
 * Alert on lcd and muted on lcd fail contrast and must not be added.
 */
export const PAIR_LIST: readonly Pair[] = [
  { text: "lcd", background: "night", use: "main text" },
  { text: "muted", background: "night", use: "secondary text" },
  { text: "alert", background: "night", use: "emergency text" },
  { text: "urgent", background: "night", use: "urgent alert text" },
  { text: "night", background: "alert", use: "text inside an emergency button or banner" },
  { text: "night", background: "lcd", use: "text on LCD panels and selected buttons" },
  { text: "night", background: "urgent", use: "text in urgent priority selected button" },
];

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2 contrast ratio between two `#rrggbb` colours, from 1 to 21. */
export function contrastRatio(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}
