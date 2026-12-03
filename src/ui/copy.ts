import type { ErrorCode, Priority, Status } from "../domain";

export const PHRASES = {
  waiting: "Waiting for signal",
  sentWhenBack: "Sent when you are back online",
  tooLong: "Messages can be up to 140 characters.",
  empty: "Write a message first.",
  noRecipient: "Write who it is for first.",
  noName: "Write a name first.",
  nameTooLong: "Names can be up to 20 characters.",
  noAlerts: "No alerts yet.",
  nothingSent: "Nothing sent yet.",
  savedOffline: "Saved. Sent when you are back online.",
  sentNow: "Sent.",
  notFound: "We could not find that message.",
  notReplacement: "Pulse is not a replacement for emergency services.",
  demoLink: "This demo link works between tabs on one device.",
  updateReady: "A new version is ready.",
  notAcknowledged: "NOT ACKNOWLEDGED",
  noAnswer: "No answer yet",
  fastLabel: "Fast escalation (demo)",
  demoNote: "Demo mode: alerts escalate after 10 seconds.",
  stillWaiting: (name: string): string => `Still waiting: EMERGENCY from ${name}`,
} as const;

export const PLAIN_WARNING =
  "Alerts pass through a shared relay and stay there for up to 24 hours. Do not send private information.";

const STATUS_WORDS: Readonly<Record<Status, string>> = {
  queued: "Waiting for signal",
  sent: "Sent",
  delivered: "Delivered",
  read: "Seen",
  acknowledged: "Got it",
};

export function statusWord(status: Status): string {
  return STATUS_WORDS[status];
}

const PRIORITY_LABELS: Readonly<
  Record<Priority, "EMERGENCY" | "URGENT" | "ROUTINE">
> = {
  emergency: "EMERGENCY",
  urgent: "URGENT",
  routine: "ROUTINE",
};

export function priorityLabel(p: Priority): "EMERGENCY" | "URGENT" | "ROUTINE" {
  return PRIORITY_LABELS[p];
}

export function composeError(code: ErrorCode | "NO_RECIPIENT"): string {
  switch (code) {
    case "EMPTY_BODY":
      return PHRASES.empty;
    case "BODY_TOO_LONG":
      return PHRASES.tooLong;
    case "NO_RECIPIENT":
      return PHRASES.noRecipient;
    default:
      return "Something went wrong with that message. Try again.";
  }
}

const PREVIEW_LENGTH = 60;

/** First 60 characters of the body, followed by "…" when it was cut. */
export function preview(body: string): string {
  const chars = Array.from(body);
  if (chars.length <= PREVIEW_LENGTH) return body;
  return chars.slice(0, PREVIEW_LENGTH).join("") + "…";
}

export function waitingText(n: number): string {
  return `${n} waiting for signal`;
}
