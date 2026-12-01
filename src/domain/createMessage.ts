import {
  err,
  ok,
  type CreateMessageInput,
  type Message,
  type Priority,
  type Result,
} from "./types";

const MAX_BODY_LENGTH = 140;

function isPriority(value: unknown): value is Priority {
  return value === "routine" || value === "urgent" || value === "emergency";
}

/**
 * Validates the input and builds a queued message.
 * Errors are checked in this order: BAD_PRIORITY, EMPTY_BODY, BODY_TOO_LONG.
 * The caller supplies `id` and `now`.
 */
export function createMessage(
  input: CreateMessageInput,
  id: string,
  now: number,
): Result<Message> {
  const priority = input.priority;
  if (!isPriority(priority)) return err("BAD_PRIORITY");

  const body = input.body.trim();
  if (body.length === 0) return err("EMPTY_BODY");
  if (body.length > MAX_BODY_LENGTH) return err("BODY_TOO_LONG");

  return ok({
    id,
    from: input.from,
    to: input.to,
    body,
    priority,
    createdAt: now,
    status: "queued",
    history: [{ status: "queued", at: now }],
  });
}
