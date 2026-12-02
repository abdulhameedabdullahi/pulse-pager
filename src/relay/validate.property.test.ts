// @vitest-environment node
// Feature: relay-transport, Property R1: Validation
// **Validates: Requirements 1.1, 1.2, 1.4, 2.1, 2.2, 2.3, 2.4, 2.6, 2.7, 2.8**
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  arbBoundaryEnvelope,
  arbEnvelopeWithExtras,
  arbInvalidEnvelope,
  arbJsonValue,
  arbNearDevice,
  arbNearRoom,
  arbPaddedEnvelope,
  arbValidEnvelope,
  arbValidRecipient,
  envelopeBytes,
  isValidByReference,
} from "../test-utils/relayArbitraries";
import { handleSend } from "./handlers";
import { createMemoryBackend } from "./memoryStore";
import type { Backend } from "./store";
import {
  validateDevice,
  validateEnvelope,
  validateRecipient,
  validateRoom,
} from "./validate";

// Independent references, written without the code under test.
function roomOk(s: unknown): boolean {
  return typeof s === "string" && /^[a-z0-9-]{6,32}$/.test(s);
}

function deviceOk(s: unknown): boolean {
  if (typeof s !== "string") return false;
  const t = s.trim();
  const n = [...t].length;
  if (n < 1 || n > 20) return false;
  if (t === "*") return false;
  for (const ch of t) {
    const c = ch.codePointAt(0) ?? 0;
    if (c < 32 || (c >= 127 && c <= 159)) return false;
  }
  return true;
}

function envelopeOk(v: unknown): boolean {
  return isValidByReference(v) && envelopeBytes(v) <= 4096;
}

const arbAnyEnvelope: fc.Arbitrary<unknown> = fc.oneof(
  arbValidEnvelope,
  arbEnvelopeWithExtras,
  arbInvalidEnvelope,
  arbJsonValue,
  arbPaddedEnvelope,
  arbBoundaryEnvelope,
);

describe("R1 validation rules match the reference", () => {
  it("validateRoom accepts exactly the rule", () => {
    fc.assert(
      fc.property(fc.oneof(arbNearRoom, fc.anything()), (input) => {
        expect(validateRoom(input).ok).toBe(roomOk(input));
      }),
    );
  });

  it("validateDevice accepts exactly the rule and returns the trimmed name", () => {
    fc.assert(
      fc.property(fc.oneof(arbNearDevice, fc.anything()), (input) => {
        const r = validateDevice(input);
        expect(r.ok).toBe(deviceOk(input));
        if (r.ok) expect(r.value).toBe((input as string).trim());
      }),
    );
  });

  it("validateRecipient accepts * or a valid device", () => {
    fc.assert(
      fc.property(fc.oneof(arbNearDevice, arbValidRecipient), (input) => {
        expect(validateRecipient(input).ok).toBe(input === "*" || deviceOk(input));
      }),
    );
  });

  it("validateEnvelope accepts exactly a valid shape of at most 4096 bytes", () => {
    fc.assert(
      fc.property(arbAnyEnvelope, (input) => {
        expect(validateEnvelope(input).ok).toBe(envelopeOk(input));
      }),
    );
  });
});

describe("R1 through handleSend", () => {
  const NOW = () => 10 * 60_000;

  function spyBackend(): { backend: Backend; writes: () => number } {
    const inner = createMemoryBackend();
    let count = 0;
    const backend: Backend = {
      limiter: inner.limiter,
      store: {
        ...inner.store,
        async append(...args) {
          count++;
          return inner.store.append(...args);
        },
        async touch(...args) {
          count++;
          return inner.store.touch(...args);
        },
      },
    };
    return { backend, writes: () => count };
  }

  it("every rejected input gives 400 and no store write; accepted input gives 200", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(arbNearRoom, fc.constant("room-one")),
        fc.oneof(arbNearDevice, fc.constant("ann")),
        fc.oneof(arbNearDevice, arbValidRecipient),
        fc.oneof(arbAnyEnvelope, arbValidEnvelope),
        async (room, from, to, envelope) => {
          const { backend, writes } = spyBackend();
          const text = JSON.stringify({ room, from, to, envelope });
          const res = await handleSend(
            new Request("http://relay.test/api/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: text,
            }),
            { backend, now: NOW },
          );
          // What the handler sees after the JSON round trip.
          const seen = JSON.parse(text) as Record<string, unknown>;
          const accept =
            roomOk(seen.room) &&
            deviceOk(seen.from) &&
            (seen.to === "*" || deviceOk(seen.to)) &&
            envelopeOk(seen.envelope);
          if (accept) {
            expect(res.status).toBe(200);
          } else {
            expect(res.status).toBe(400);
            expect(writes()).toBe(0);
          }
        },
      ),
    );
  });
});
