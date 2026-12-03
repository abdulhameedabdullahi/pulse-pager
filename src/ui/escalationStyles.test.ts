import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PHRASES } from "./copy";

const uiDir = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(uiDir, "styles/app.css"), "utf8");

// Extract the content of the prefers-reduced-motion block.
const motionBlock = (() => {
  const start = css.indexOf("@media (prefers-reduced-motion: reduce)");
  if (start === -1) return "";
  let depth = 0;
  let i = start;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") { depth--; if (depth === 0) break; }
  }
  return css.slice(start, i + 1);
})();

describe("escalation CSS rules", () => {
  it("reduced-motion block turns off reminder animation explicitly", () => {
    expect(motionBlock).toContain(".emergency-banner--reminder");
    expect(motionBlock).toContain("animation: none");
  });

  it(".emergency-banner--reminder uses no banner-slide animation", () => {
    // Find the reminder rule outside the media block
    const reminderRuleMatch = /\.emergency-banner--reminder\s*\{([^}]*)\}/g;
    const matches: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = reminderRuleMatch.exec(css)) !== null) {
      // Exclude what is inside the media query
      if (!motionBlock.includes(m[0])) matches.push(m[1] ?? "");
    }
    for (const rule of matches) {
      expect(rule).not.toContain("banner-slide");
      expect(rule).not.toContain("infinite");
    }
  });

  it(".not-ack declares no animation", () => {
    const notAckRule = /\.not-ack\s*\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = notAckRule.exec(css)) !== null) {
      if (!motionBlock.includes(m[0])) {
        expect(m[1] ?? "").not.toContain("animation");
      }
    }
  });
});

// Words to avoid per .kiro/steering/plain-language.md
const FORBIDDEN = ["sync", "syncing", "payload", "offline mode", "no connectivity",
  "queued for transmission", "ack ", "error code", "exception"];

describe("escalation copy phrases", () => {
  it("new escalation phrases do not use forbidden words", () => {
    const escalationPhrases = [
      PHRASES.notAcknowledged,
      PHRASES.noAnswer,
      PHRASES.fastLabel,
      PHRASES.demoNote,
      PHRASES.stillWaiting("Sample"),
    ];
    for (const phrase of escalationPhrases) {
      for (const word of FORBIDDEN) {
        expect(phrase.toLowerCase()).not.toContain(word.toLowerCase());
      }
    }
  });

  it("escalation phrases do not claim the alert replaces emergency services", () => {
    const emergency = "replacement for emergency services";
    const phrases = [PHRASES.notAcknowledged, PHRASES.noAnswer, PHRASES.fastLabel];
    for (const phrase of phrases) {
      expect(phrase.toLowerCase()).not.toContain(emergency);
    }
  });
});
