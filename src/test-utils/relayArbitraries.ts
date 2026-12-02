import fc from "fast-check";
import { STATUS_ORDER } from "../domain/types";
import type { Message } from "../domain/types";
import type { Envelope } from "../sync/types";
import { arbPriority, arbStatus } from "./arbitraries";

const ROOM_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789-".split("");
const DEVICE_CHARS = "abcXYZ019 -_.é€😀".split("");
const CONTROL_CHARS = ["\u0000", "\u0007", "\t", "\n", "\u001f", "\u007f", "\u0085", "\u009f"];
const WS_CHARS = [" ", "\t", "\n", "\r", "\u00a0", "\u2003"];

/** Size in bytes of the JSON text, as the relay measures it. */
export function envelopeBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

// ---------- Room codes ----------

/** A room code that follows the rule: 6 to 32 of a-z, 0-9, "-". */
export const arbValidRoom: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...ROOM_CHARS),
  minLength: 6,
  maxLength: 32,
});

/** Strings close to the room rule: edge lengths, upper case, "_", spaces, other characters. */
export const arbNearRoom: fc.Arbitrary<string> = fc.oneof(
  arbValidRoom,
  // edge lengths 0, 5, 6, 32, 33 and 40 made of valid characters
  fc
    .constantFrom(0, 5, 6, 32, 33, 40)
    .chain((n) =>
      fc.string({ unit: fc.constantFrom(...ROOM_CHARS), minLength: n, maxLength: n }),
    ),
  // a valid room with one bad character put in
  fc
    .tuple(
      arbValidRoom,
      fc.constantFrom("A", "Z", "_", " ", ".", "é", "\n", "/", ":", "*"),
      fc.nat(),
    )
    .map(([room, ch, i]) => {
      const at = i % (room.length + 1);
      return room.slice(0, at) + ch + room.slice(at);
    }),
  fc.string({ maxLength: 40 }),
);

// ---------- Device names ----------

/** A device name that is already trimmed and follows the rule. */
export const arbValidDevice: fc.Arbitrary<string> = fc
  .string({ unit: fc.constantFrom(...DEVICE_CHARS), minLength: 1, maxLength: 20 })
  .filter((s) => s.trim() === s && s.length > 0 && Array.from(s).length <= 20 && s !== "*");

const arbPad = fc.string({
  unit: fc.constantFrom(...WS_CHARS),
  minLength: 0,
  maxLength: 3,
});

/** Strings close to the device rule: padding, edge lengths, control characters, "*". */
export const arbNearDevice: fc.Arbitrary<string> = fc.oneof(
  arbValidDevice,
  fc.tuple(arbPad, arbValidDevice, arbPad).map(([a, d, b]) => a + d + b),
  fc.string({ unit: fc.constantFrom(" ", "\t", "\n"), minLength: 0, maxLength: 6 }),
  fc
    .constantFrom(0, 1, 19, 20, 21, 22)
    .chain((n) =>
      fc.string({ unit: fc.constantFrom("a", "b", "0"), minLength: n, maxLength: n }),
    ),
  fc
    .tuple(arbValidDevice, fc.constantFrom(...CONTROL_CHARS), fc.nat())
    .map(([d, c, i]) => {
      const at = i % (d.length + 1);
      return d.slice(0, at) + c + d.slice(at);
    }),
  fc.constantFrom("*", " * ", "**", "\t*"),
  fc.string({ maxLength: 25 }),
);

/** A recipient that can be valid: "*" or a valid device. */
export const arbValidRecipient: fc.Arbitrary<string> = fc.oneof(
  { weight: 1, arbitrary: fc.constant("*") },
  { weight: 3, arbitrary: arbValidDevice },
);

// ---------- JSON values ----------

/** Any JSON value, with the odd non-JSON value (undefined, NaN, Infinity) mixed in. */
export const arbJsonValue: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 8, arbitrary: fc.jsonValue() as fc.Arbitrary<unknown> },
  {
    weight: 1,
    arbitrary: fc.constantFrom<unknown>(undefined, NaN, Infinity, -Infinity, null),
  },
);

// ---------- Valid envelopes ----------

const arbText = fc.string({ maxLength: 40 });

/** A message with any strings (the relay does not check the 140 character rule). */
export const arbRelayMessage: fc.Arbitrary<Message> = fc
  .record({
    id: fc.string({ minLength: 1, maxLength: 16 }),
    from: arbText,
    to: arbText,
    body: arbText,
    priority: arbPriority,
    createdAt: fc.integer({ min: 0, max: 2_000_000_000 }),
    status: arbStatus,
    atList: fc.array(fc.integer({ min: 0, max: 2_000_000_000 }), {
      minLength: 0,
      maxLength: STATUS_ORDER.length,
    }),
  })
  .map(({ atList, ...rest }) => ({
    ...rest,
    history: atList.map((at, i) => ({ status: STATUS_ORDER[i] ?? "queued", at })),
  }));

export const arbMessageEnvelope: fc.Arbitrary<Envelope> = arbRelayMessage.map(
  (message) => ({ kind: "MESSAGE" as const, message }),
);

export const arbStatusEnvelope: fc.Arbitrary<Envelope> = fc
  .record({
    id: arbText,
    status: arbStatus,
    at: fc.integer({ min: 0, max: 2_000_000_000 }),
  })
  .map((r) => ({ kind: "STATUS" as const, ...r }));

export const arbHelloEnvelope: fc.Arbitrary<Envelope> = arbText.map((device) => ({
  kind: "HELLO" as const,
  device,
}));

/** A well-formed envelope of any kind. Small, so under the size limit. */
export const arbValidEnvelope: fc.Arbitrary<Envelope> = fc.oneof(
  arbMessageEnvelope,
  arbStatusEnvelope,
  arbHelloEnvelope,
);

/** A valid envelope with extra fields the relay must drop. */
export const arbEnvelopeWithExtras: fc.Arbitrary<Record<string, unknown>> = fc
  .tuple(arbValidEnvelope, fc.dictionary(fc.constantFrom("x", "extra", "note"), fc.jsonValue()))
  .map(([env, extras]) => ({ ...extras, ...env }));

// ---------- Invalid envelopes ----------

type Obj = Record<string, unknown>;

const WRONG_VALUES: readonly unknown[] = [
  null,
  42,
  true,
  "",
  "nope",
  [],
  {},
  Number.NaN,
  Number.POSITIVE_INFINITY,
];

function pick(keys: readonly string[]): fc.Arbitrary<string> {
  return fc.constantFrom(...keys);
}

function breakField(obj: Obj, key: string, how: "remove" | "wrong", wrong: unknown): Obj {
  const copy: Obj = { ...obj };
  if (how === "remove") delete copy[key];
  else copy[key] = wrong;
  return copy;
}

const arbWrong = fc.constantFrom(...WRONG_VALUES);
const arbHow = fc.constantFrom<"remove" | "wrong">("remove", "wrong");

const arbBadMessageEnvelope: fc.Arbitrary<unknown> = fc
  .tuple(
    arbRelayMessage,
    pick([
      "id",
      "from",
      "to",
      "body",
      "priority",
      "createdAt",
      "status",
      "history",
    ]),
    arbHow,
    arbWrong,
  )
  .map(([m, key, how, wrong]) => ({
    kind: "MESSAGE",
    message: breakField(m as unknown as Obj, key, how, wrong),
  }))
  // a field can already be "wrong" in a way that is still valid (for example "" for a string)
  .filter((e) => !isValidByReference(e));

const arbBadStatusEnvelope: fc.Arbitrary<unknown> = fc
  .tuple(
    arbStatusEnvelope,
    pick(["kind", "id", "status", "at"]),
    arbHow,
    arbWrong.filter((w) => w !== "STATUS"),
  )
  .map(([e, key, how, wrong]) => breakField(e as unknown as Obj, key, how, wrong))
  .filter((e) => !isValidByReference(e));

const arbBadHelloEnvelope: fc.Arbitrary<unknown> = fc
  .tuple(arbHelloEnvelope, pick(["device"]), arbHow, arbWrong)
  .map(([e, key, how, wrong]) => breakField(e as unknown as Obj, key, how, wrong))
  .filter((e) => !isValidByReference(e));

const arbBadPriorityMessage: fc.Arbitrary<unknown> = fc
  .tuple(arbRelayMessage, fc.constantFrom("URGENT", "high", "", "Routine"))
  .map(([m, priority]) => ({ kind: "MESSAGE", message: { ...m, priority } }));

const arbBadHistory: fc.Arbitrary<unknown> = fc
  .tuple(
    arbRelayMessage,
    fc.constantFrom<unknown>(
      [null],
      [{ status: "queued" }],
      [{ at: 1 }],
      [{ status: "gone", at: 1 }],
      [{ status: "sent", at: "1" }],
      "history",
    ),
  )
  .map(([m, history]) => ({ kind: "MESSAGE", message: { ...m, history } }));

const arbUnknownKind: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom<unknown>(
    { kind: "message" },
    { kind: "PING" },
    { kind: "" },
    { kind: 1 },
    { kind: null },
    {},
  ),
  arbValidEnvelope.map((e) => ({ ...e, kind: "OTHER" })),
);

/** A value that is not an envelope: any JSON value that is not a valid one, plus bad shapes. */
export const arbInvalidEnvelope: fc.Arbitrary<unknown> = fc.oneof(
  arbBadMessageEnvelope,
  arbBadStatusEnvelope,
  arbBadHelloEnvelope,
  arbBadPriorityMessage,
  arbBadHistory,
  arbUnknownKind,
  fc.constantFrom<unknown>(null, undefined, 1, "MESSAGE", true, []),
);

// ---------- Padded envelopes around 4096 bytes ----------

export const SIZE_LIMIT = 4096;

/** A string of exactly `bytes` UTF-8 bytes, built from characters of width 1 to 4. */
function fillerOfBytes(bytes: number, width: 1 | 2 | 3 | 4): string {
  const unit = { 1: "a", 2: "é", 3: "€", 4: "😀" }[width];
  const count = Math.floor(bytes / width);
  return unit.repeat(count) + "a".repeat(bytes - count * width);
}

function padTo(
  make: (filler: string) => Envelope,
  target: number,
  width: 1 | 2 | 3 | 4,
): Envelope {
  const base = envelopeBytes(make(""));
  const need = Math.max(0, target - base);
  return make(fillerOfBytes(need, width));
}

const arbWidth = fc.constantFrom<1 | 2 | 3 | 4>(1, 2, 3, 4);
const arbPadTarget = fc.integer({ min: SIZE_LIMIT - 6, max: SIZE_LIMIT + 6 });

const makers: ReadonlyArray<(filler: string) => Envelope> = [
  (f) => ({
    kind: "MESSAGE",
    message: {
      id: "m1",
      from: "a",
      to: "b",
      body: f,
      priority: "routine",
      createdAt: 1,
      status: "queued",
      history: [{ status: "queued", at: 1 }],
    },
  }),
  (f) => ({ kind: "STATUS", id: f, status: "sent", at: 1 }),
  (f) => ({ kind: "HELLO", device: f }),
];

/**
 * A valid envelope whose JSON size is within 6 bytes of 4096, using ASCII and
 * multi-byte characters. Callers check the real size with `envelopeBytes`.
 */
export const arbPaddedEnvelope: fc.Arbitrary<Envelope> = fc
  .tuple(fc.constantFrom(...makers), arbPadTarget, arbWidth)
  .map(([make, target, width]) => padTo(make, target, width));

/** A padded envelope that is exactly 4096 or 4097 bytes. */
export const arbBoundaryEnvelope: fc.Arbitrary<Envelope> = fc
  .tuple(fc.constantFrom(...makers), fc.constantFrom(SIZE_LIMIT, SIZE_LIMIT + 1), arbWidth)
  .map(([make, target, width]) => padTo(make, target, width));

// ---------- Sequences of sends ----------

export interface SendCall {
  readonly from: string;
  readonly to: string;
  readonly envelope: Envelope;
  /** Time of the call, in ms. Never goes down within a sequence. */
  readonly now: number;
}

const DEVICE_POOL = ["alice", "bob", "carol", "dave"] as const;
const arbPoolDevice = fc.constantFrom(...DEVICE_POOL);

/**
 * Sends between a few devices, with named recipients and "*".
 * Devices come from a small pool so mailboxes collect several writes.
 */
export const arbSendSequence: fc.Arbitrary<SendCall[]> = fc
  .array(
    fc.record({
      from: arbPoolDevice,
      to: fc.oneof(
        { weight: 1, arbitrary: fc.constant("*") },
        { weight: 3, arbitrary: arbPoolDevice },
      ),
      envelope: fc.oneof(arbStatusEnvelope, arbHelloEnvelope, arbMessageEnvelope),
      dt: fc.integer({ min: 0, max: 5_000 }),
    }),
    { minLength: 0, maxLength: 40 },
  )
  .map((calls) => {
    let now = 1_000_000;
    return calls.map(({ dt, ...rest }) => {
      now += dt;
      return { ...rest, now };
    });
  });

// ---------- Reference check ----------

/**
 * An independent check of the envelope shape, written separately from
 * `src/relay/validate.ts`. It does not check size.
 */
export function isValidByReference(v: unknown): boolean {
  const isObj = (x: unknown): x is Obj =>
    typeof x === "object" && x !== null && !Array.isArray(x);
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const status = (x: unknown) => typeof x === "string" && STATUS_ORDER.some((s) => s === x);
  if (!isObj(v)) return false;
  if (v.kind === "HELLO") return typeof v.device === "string";
  if (v.kind === "STATUS") {
    return typeof v.id === "string" && status(v.status) && num(v.at);
  }
  if (v.kind === "MESSAGE") {
    const m = v.message;
    if (!isObj(m)) return false;
    if (!Array.isArray(m.history)) return false;
    return (
      typeof m.id === "string" &&
      typeof m.from === "string" &&
      typeof m.to === "string" &&
      typeof m.body === "string" &&
      (m.priority === "routine" || m.priority === "urgent" || m.priority === "emergency") &&
      num(m.createdAt) &&
      status(m.status) &&
      m.history.every((h) => isObj(h) && status(h.status) && num(h.at))
    );
  }
  return false;
}
