import type { Message } from "../domain";
import type { Alerter } from "./store";

export type { Alerter };

const SOUND_KEY = "pulse.sound";
const BEEP_HZ = 880;
const BEEP_SECONDS = 0.2;
const VIBRATE_PATTERN = [200, 100, 200];

let interacted = false;

/** Sets a flag on the first pointerdown, keydown or touchstart. Returns a cleanup. */
export function trackInteraction(
  target: Window | undefined = typeof window === "undefined" ? undefined : window,
): () => void {
  if (!target) return () => {};
  const events = ["pointerdown", "keydown", "touchstart"] as const;
  const onFirst = () => {
    interacted = true;
    remove();
  };
  function remove(): void {
    try {
      for (const name of events) target?.removeEventListener(name, onFirst);
    } catch {
      // Nothing to clean up.
    }
  }
  try {
    for (const name of events) target.addEventListener(name, onFirst);
  } catch {
    return () => {};
  }
  return remove;
}

function hasInteractedDefault(): boolean {
  return interacted;
}

/** Sound is on when nothing is saved or storage is not available. */
export function getSoundPreference(): boolean {
  try {
    return sessionStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundPreference(on: boolean): void {
  try {
    sessionStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // The choice just is not kept.
  }
}

type AudioContextCtor = new () => AudioContext;

function defaultBeep(): void {
  const w = globalThis as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (typeof Ctor !== "function") return;
  const ctx = new Ctor();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = BEEP_HZ;
  gain.gain.value = 0.2;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.onended = () => {
    void ctx.close().catch(() => {});
  };
  osc.start();
  osc.stop(ctx.currentTime + BEEP_SECONDS);
}

function defaultVibrate(pattern: number[]): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(pattern);
  }
}

export function createAlerter(deps: {
  isSoundOn?: () => boolean;
  hasInteracted?: () => boolean;
  beep?: () => void;
  vibrate?: (pattern: number[]) => void;
} = {}): Alerter {
  const isSoundOn = deps.isSoundOn ?? getSoundPreference;
  const hasInteracted = deps.hasInteracted ?? hasInteractedDefault;
  const beep = deps.beep ?? defaultBeep;
  const vibrate = deps.vibrate ?? defaultVibrate;

  return {
    notify(_message: Message): void {
      try {
        vibrate(VIBRATE_PATTERN);
      } catch {
        // No vibration here.
      }
      try {
        if (hasInteracted() && isSoundOn()) beep();
      } catch {
        // No sound here.
      }
    },
  };
}
