import { ok, type Message, type ReceiveResult, type Result } from "./types";

/**
 * Adds a message to the inbox as delivered.
 * A message id already in the inbox is not an error: the same inbox array
 * is returned with `duplicate: true`. The input is never changed.
 * The caller supplies `now`.
 */
export function receive(
  inbox: readonly Message[],
  message: Message,
  now: number,
): Result<ReceiveResult> {
  if (inbox.some((m) => m.id === message.id)) {
    return ok({ inbox, duplicate: true });
  }
  const delivered: Message = {
    ...message,
    status: "delivered",
    history: [...message.history, { status: "delivered", at: now }],
  };
  return ok({ inbox: [...inbox, delivered], duplicate: false });
}
