import { STATUS_ORDER } from "../domain/types";
import type { HistoryEntry, Message, Priority, Status } from "../domain/types";
import type { Envelope } from "../sync/types";

export type RelayErrorCode =
  | "BAD_ROOM"
  | "BAD_DEVICE"
  | "BAD_ENVELOPE"
  | "ENVELOPE_TOO_LARGE"
  | "BAD_SINCE";

export type RelayResult<T, E extends RelayErrorCode = RelayErrorCode> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export const MAX_ENVELOPE_BYTES = 4096;
export const ANY_DEVICE = "*";

const ROOM_PATTERN = /^[a-z0-9-]{6,32}$/;
const PRIORITIES: readonly string[] = ["routine", "urgent", "emergency"];

function good<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

function bad<E extends RelayErrorCode>(error: E): { ok: false; error: E } {
  return { ok: false, error };
}

export function validateRoom(input: unknown): RelayResult<string, "BAD_ROOM"> {
  if (typeof input === "string" && ROOM_PATTERN.test(input)) return good(input);
  return bad("BAD_ROOM");
}

function hasControlCharacter(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (cp <= 31 || (cp >= 127 && cp <= 159)) return true;
  }
  return false;
}

export function validateDevice(
  input: unknown,
): RelayResult<string, "BAD_DEVICE"> {
  if (typeof input !== "string") return bad("BAD_DEVICE");
  const name = input.trim();
  const length = Array.from(name).length;
  if (length < 1 || length > 20) return bad("BAD_DEVICE");
  if (name === ANY_DEVICE) return bad("BAD_DEVICE");
  if (hasControlCharacter(name)) return bad("BAD_DEVICE");
  return good(name);
}

export function validateRecipient(
  input: unknown,
): RelayResult<string, "BAD_DEVICE"> {
  if (input === ANY_DEVICE) return good(ANY_DEVICE);
  return validateDevice(input);
}

export function validateSince(
  input?: unknown,
): RelayResult<number, "BAD_SINCE"> {
  if (input === undefined || input === null) return good(0);
  let n: number;
  if (typeof input === "number") {
    n = input;
  } else if (typeof input === "string" && /^[0-9]+$/.test(input)) {
    n = Number(input);
  } else {
    return bad("BAD_SINCE");
  }
  if (!Number.isSafeInteger(n) || n < 0) return bad("BAD_SINCE");
  return good(n);
}

type Obj = Record<string, unknown>;

function isObject(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isStatus(v: unknown): v is Status {
  return typeof v === "string" && (STATUS_ORDER as readonly string[]).includes(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function rebuildHistory(v: unknown): HistoryEntry[] | null {
  if (!Array.isArray(v)) return null;
  const out: HistoryEntry[] = [];
  for (const entry of v) {
    if (!isObject(entry)) return null;
    if (!isStatus(entry.status) || !isFiniteNumber(entry.at)) return null;
    out.push({ status: entry.status, at: entry.at });
  }
  return out;
}

function rebuildMessage(v: unknown): Message | null {
  if (!isObject(v)) return null;
  const { id, from, to, body, priority, createdAt, status } = v;
  if (
    typeof id !== "string" ||
    typeof from !== "string" ||
    typeof to !== "string" ||
    typeof body !== "string" ||
    typeof priority !== "string" ||
    !PRIORITIES.includes(priority) ||
    !isFiniteNumber(createdAt) ||
    !isStatus(status)
  ) {
    return null;
  }
  const history = rebuildHistory(v.history);
  if (history === null) return null;
  return {
    id,
    from,
    to,
    body,
    priority: priority as Priority,
    createdAt,
    status,
    history,
  };
}

function rebuildEnvelope(v: unknown): Envelope | null {
  if (!isObject(v)) return null;
  switch (v.kind) {
    case "MESSAGE": {
      const message = rebuildMessage(v.message);
      return message === null ? null : { kind: "MESSAGE", message };
    }
    case "STATUS": {
      if (
        typeof v.id !== "string" ||
        !isStatus(v.status) ||
        !isFiniteNumber(v.at)
      ) {
        return null;
      }
      return { kind: "STATUS", id: v.id, status: v.status, at: v.at };
    }
    case "HELLO":
      return typeof v.device === "string"
        ? { kind: "HELLO", device: v.device }
        : null;
    default:
      return null;
  }
}

function utf8Size(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function validateEnvelope(
  input: unknown,
): RelayResult<Envelope, "BAD_ENVELOPE" | "ENVELOPE_TOO_LARGE"> {
  try {
    const rebuilt = rebuildEnvelope(input);
    if (rebuilt === null) return bad("BAD_ENVELOPE");
    const json = JSON.stringify(input);
    if (typeof json !== "string") return bad("BAD_ENVELOPE");
    if (utf8Size(json) > MAX_ENVELOPE_BYTES) return bad("ENVELOPE_TOO_LARGE");
    return good(rebuilt);
  } catch {
    return bad("BAD_ENVELOPE");
  }
}
