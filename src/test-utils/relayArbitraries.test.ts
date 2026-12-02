import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  arbBoundaryEnvelope,
  arbInvalidEnvelope,
  arbPaddedEnvelope,
  arbSendSequence,
  arbValidEnvelope,
  envelopeBytes,
  isValidByReference,
  SIZE_LIMIT,
} from "./relayArbitraries";

describe("relay arbitraries", () => {
  it("valid envelopes pass the reference check and invalid ones fail it", () => {
    fc.assert(fc.property(arbValidEnvelope, (e) => isValidByReference(e)));
    fc.assert(fc.property(arbInvalidEnvelope, (e) => !isValidByReference(e)));
  });

  it("padded envelopes land within 6 bytes of the limit", () => {
    fc.assert(
      fc.property(arbPaddedEnvelope, (e) => {
        expect(Math.abs(envelopeBytes(e) - SIZE_LIMIT)).toBeLessThanOrEqual(6);
      }),
    );
  });

  it("boundary envelopes are exactly 4096 or 4097 bytes", () => {
    fc.assert(
      fc.property(arbBoundaryEnvelope, (e) => {
        expect([SIZE_LIMIT, SIZE_LIMIT + 1]).toContain(envelopeBytes(e));
      }),
    );
  });

  it("send sequences never go back in time", () => {
    fc.assert(
      fc.property(arbSendSequence, (calls) =>
        calls.every((c, i) => i === 0 || c.now >= (calls[i - 1]?.now ?? 0)),
      ),
    );
  });
});
