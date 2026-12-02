import {
  ANY_DEVICE,
  validateDevice,
  validateEnvelope,
  validateRecipient,
  validateRoom,
  validateSince,
} from "./validate";
import { DEFAULT_SENDS_PER_MINUTE } from "./store";
import type { Backend } from "./store";

export interface HandlerDeps {
  readonly backend: Backend;
  /** Returns the current time in milliseconds. */
  readonly now: () => number;
  /** Valid sends allowed per room per minute. */
  readonly limit?: number;
}

type ErrorCode =
  | "METHOD_NOT_ALLOWED"
  | "BAD_JSON"
  | "BAD_ROOM"
  | "BAD_DEVICE"
  | "BAD_ENVELOPE"
  | "ENVELOPE_TOO_LARGE"
  | "BAD_SINCE"
  | "RATE_LIMITED"
  | "STORE_FAILED";

function json(status: number, body: unknown, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extra,
    },
  });
}

function fail(status: number, error: ErrorCode, extra?: Record<string, string>): Response {
  return json(status, { error }, extra);
}

export async function handleSend(request: Request, deps: HandlerDeps): Promise<Response> {
  if (request.method !== "POST") {
    return fail(405, "METHOD_NOT_ALLOWED", { Allow: "POST" });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "BAD_JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(400, "BAD_JSON");
  }
  const input = body as Record<string, unknown>;

  const room = validateRoom(input.room);
  if (!room.ok) return fail(400, room.error);
  const from = validateDevice(input.from);
  if (!from.ok) return fail(400, from.error);
  const to = validateRecipient(input.to);
  if (!to.ok) return fail(400, to.error);
  const envelope = validateEnvelope(input.envelope);
  if (!envelope.ok) return fail(400, envelope.error);

  try {
    const { store, limiter } = deps.backend;
    const now = deps.now();

    const hit = await limiter.hit(room.value, now, deps.limit ?? DEFAULT_SENDS_PER_MINUTE);
    if (!hit.allowed) {
      return fail(429, "RATE_LIMITED", {
        "Retry-After": String(Math.max(1, Math.ceil(hit.retryAfterSec))),
      });
    }

    await store.touch(room.value, from.value, now);

    let targets: string[];
    if (to.value === ANY_DEVICE) {
      const devices = await store.listDevices(room.value, now);
      targets = devices.filter((d) => d !== from.value);
    } else {
      targets = [to.value];
    }

    for (const target of targets) {
      await store.append(room.value, target, envelope.value, now);
    }
    return json(200, { ok: true });
  } catch {
    return fail(503, "STORE_FAILED");
  }
}

export async function handlePoll(request: Request, deps: HandlerDeps): Promise<Response> {
  if (request.method !== "GET") {
    return fail(405, "METHOD_NOT_ALLOWED", { Allow: "GET" });
  }

  let params: URLSearchParams;
  try {
    params = new URL(request.url).searchParams;
  } catch {
    return fail(400, "BAD_ROOM");
  }

  const room = validateRoom(params.get("room"));
  if (!room.ok) return fail(400, room.error);
  const device = validateDevice(params.get("device"));
  if (!device.ok) return fail(400, device.error);
  const since = validateSince(params.get("since"));
  if (!since.ok) return fail(400, since.error);

  try {
    const { store } = deps.backend;
    const now = deps.now();
    await store.touch(room.value, device.value, now);
    const items = await store.readSince(room.value, device.value, since.value, now);
    const cursor = items.reduce((max, item) => Math.max(max, item.seq), since.value);
    return json(200, {
      envelopes: items.map((item) => ({ seq: item.seq, envelope: item.envelope })),
      cursor,
    });
  } catch {
    return fail(503, "STORE_FAILED");
  }
}
