import fc from "fast-check";
import { STATUS_ORDER, type Message, type Priority, type Status } from "../domain/types";

const WHITESPACE_CHARS = [" ", "\t", "\n", "\r", "\u00a0", "\u2003"];
const CORE_CHARS = "abcXYZ019.,!?-é".split("");

export const arbPriority: fc.Arbitrary<Priority> = fc.constantFrom(
  "routine",
  "urgent",
  "emergency",
);

const arbWhitespace = fc.string({
  unit: fc.constantFrom(...WHITESPACE_CHARS),
  minLength: 0,
  maxLength: 5,
});

// Text with no whitespace at either end, of an exact length.
function arbCore(length: number): fc.Arbitrary<string> {
  return fc.string({
    unit: fc.constantFrom(...CORE_CHARS),
    minLength: length,
    maxLength: length,
  });
}

const arbCoreText = fc.oneof(
  // short
  fc.integer({ min: 1, max: 139 }).chain(arbCore),
  // exactly 140
  arbCore(140),
  // over 140
  fc.integer({ min: 141, max: 300 }).chain(arbCore),
);

/**
 * Bodies that mix empty, whitespace-only, short, exactly 140 and over 140
 * strings, with random leading and trailing whitespace.
 */
export const arbBody: fc.Arbitrary<string> = fc.oneof(
  fc.constant(""),
  arbWhitespace,
  fc
    .tuple(arbWhitespace, arbCoreText, arbWhitespace)
    .map(([lead, core, trail]) => lead + core + trail),
);

/** A body that fails validation: empty after trim, or longer than 140. */
export const arbBadBody: fc.Arbitrary<string> = arbBody.filter((b) => {
  const n = b.trim().length;
  return n === 0 || n > 140;
});

/** A priority string that is not one of the three valid values. */
export const arbBadPriority: fc.Arbitrary<string> = fc
  .oneof(fc.string({ maxLength: 12 }), fc.constantFrom("", "URGENT", "Routine", "high"))
  .filter((p) => p !== "routine" && p !== "urgent" && p !== "emergency");

export const arbStatus: fc.Arbitrary<Status> = fc.constantFrom(...STATUS_ORDER);

/** A valid Message with a consistent history: one entry per status up to the current one. */
export const arbMessage: fc.Arbitrary<Message> = fc
  .record({
    id: fc.string({ minLength: 1, maxLength: 12 }),
    from: fc.string({ minLength: 1, maxLength: 12 }),
    to: fc.string({ minLength: 1, maxLength: 12 }),
    body: fc.string({ unit: fc.constantFrom(...CORE_CHARS), minLength: 1, maxLength: 140 }),
    priority: arbPriority,
    createdAt: fc.integer({ min: 0, max: 1_000_000 }),
    statusIndex: fc.integer({ min: 0, max: STATUS_ORDER.length - 1 }),
    steps: fc.array(fc.integer({ min: 0, max: 10_000 }), {
      minLength: STATUS_ORDER.length,
      maxLength: STATUS_ORDER.length,
    }),
  })
  .map(({ statusIndex, steps, createdAt, ...rest }) => {
    let at = createdAt;
    const history = STATUS_ORDER.slice(0, statusIndex + 1).map((status, i) => {
      at += steps[i] ?? 0;
      return { status, at };
    });
    return { ...rest, createdAt, status: STATUS_ORDER[statusIndex] as Status, history };
  });

/**
 * Arrays of messages with unique ids and deliberately repeated createdAt
 * values (drawn from a small range) to exercise ordering tie-breaks.
 */
export const arbMessages: fc.Arbitrary<Message[]> = fc
  .array(arbMessage, { maxLength: 30 })
  .chain((msgs) =>
    fc
      .array(fc.integer({ min: 0, max: 4 }), {
        minLength: msgs.length,
        maxLength: msgs.length,
      })
      .map((times) =>
        msgs.map((m, i) => ({
          ...m,
          id: `m${i}-${m.id}`,
          createdAt: times[i] ?? 0,
        })),
      ),
  );
