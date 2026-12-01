import {
  err,
  ok,
  STATUS_ORDER,
  type Message,
  type Result,
  type Status,
} from "./types";

/**
 * Moves a message forward by one status.
 * Delivered to acknowledged is also allowed: it adds "read", then "acknowledged".
 * Backward, repeated and other skipped moves return BAD_TRANSITION.
 * The input is never changed. The caller supplies `now`.
 */
export function advanceStatus(
  message: Message,
  next: Status,
  now: number,
): Result<Message> {
  const cur = STATUS_ORDER.indexOf(message.status);
  const nxt = STATUS_ORDER.indexOf(next);
  if (cur < 0 || nxt < 0) return err("BAD_TRANSITION");

  if (nxt === cur + 1) {
    return ok({
      ...message,
      status: next,
      history: [...message.history, { status: next, at: now }],
    });
  }

  if (message.status === "delivered" && next === "acknowledged") {
    return ok({
      ...message,
      status: "acknowledged",
      history: [
        ...message.history,
        { status: "read", at: now },
        { status: "acknowledged", at: now },
      ],
    });
  }

  return err("BAD_TRANSITION");
}
