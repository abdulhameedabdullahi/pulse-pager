// @vitest-environment node
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMessage } from "../domain";
import type { Message, Priority } from "../domain";
import { createMemoryBackend, handlePoll, handleSend } from "../relay";
import type { Backend } from "../relay";
import type { State } from "../sync";
import { createRunner } from "./runner";
import type { Runner } from "./runner";
import { RelayTransport } from "./relay";

/**
 * R5 harness: two createRunner engines, each with a RelayTransport whose fetch
 * calls the real handlers over one in-memory backend. Time comes from fake
 * timers, so one clock (Date.now under vi.useFakeTimers) drives the runners,
 * the transports and the handlers. Call vi.useFakeTimers() before building.
 */

export type FaultKind = "send" | "poll";
/** "network" rejects the call. "server" returns 503. Both skip the handler. */
export type Fault = "none" | "network" | "server";

/** Decides the fault for each fetch call, in call order. */
export type FaultSource = (kind: FaultKind) => Fault;

/** Replays a generated list of faults, then returns "none". Can be switched off. */
export function createFaultPlan(faults: readonly Fault[] = []): {
  readonly source: FaultSource;
  stop(): void;
} {
  const queue = [...faults];
  let active = true;
  return {
    source: () => (active ? (queue.shift() ?? "none") : "none"),
    stop: () => {
      active = false;
    },
  };
}

const ORIGIN = "http://relay.test";
const ROOM = "e2e-room";
/** High enough that rate limiting never causes a failure in a run. */
const RAISED_LIMIT = 1_000_000;

export interface Device {
  readonly name: string;
  readonly transport: RelayTransport;
  readonly runner: Runner;
}

export interface Harness {
  readonly a: Device;
  readonly b: Device;
  readonly backend: Backend;
  /** Counts fetch calls that reached a handler. */
  readonly handled: { send: number; poll: number };
  /** Creates a message on `from` and queues it. Returns the message. */
  create(from: "a" | "b", body: string, priority?: Priority): Message;
  setOnline(device: "a" | "b", online: boolean): void;
  /** Advances the fake clock in 1 s steps, flushing promises each step. */
  advance(ms: number): Promise<void>;
  /** Advances until `done()` is true or `maxMs` has passed. */
  settle(done: () => boolean, maxMs?: number): Promise<boolean>;
  stop(): void;
}

export interface HarnessOptions {
  readonly faults?: FaultSource;
  /** Valid sends per room per minute. Defaults to a very high value. */
  readonly limit?: number;
  readonly pollMs?: number;
}

function emptyState(device: string): State {
  return {
    device,
    online: false,
    outbox: [],
    sent: [],
    inbox: [],
    attempts: {},
    nextAt: {},
  };
}

export function createHarness(options: HarnessOptions = {}): Harness {
  const backend = createMemoryBackend();
  const faults = options.faults ?? (() => "none");
  const handled = { send: 0, poll: 0 };
  const now = () => Date.now();
  const deps = { backend, now, limit: options.limit ?? RAISED_LIMIT };

  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(String(input), ORIGIN);
    const kind: FaultKind = url.pathname === "/api/poll" ? "poll" : "send";
    const fault = faults(kind);
    if (fault === "network") throw new TypeError("network error");
    if (fault === "server") return new Response("{}", { status: 503 });
    const request = new Request(url, init);
    if (kind === "poll") {
      handled.poll += 1;
      return handlePoll(request, deps);
    }
    handled.send += 1;
    return handleSend(request, deps);
  };

  function build(name: string): Device {
    let cursor = 0;
    const transport = new RelayTransport({
      room: ROOM,
      getDevice: () => name,
      cursors: {
        load: () => Promise.resolve(cursor),
        save: (n) => {
          cursor = n;
          return Promise.resolve();
        },
      },
      fetch: fetchFn,
      ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
    });
    const runner = createRunner(transport, emptyState(name), {
      onPersist: () => { },
      now,
    });
    return { name, transport, runner };
  }

  const a = build("a");
  const b = build("b");
  const byName = { a, b };
  let nextId = 0;

  const advance = async (ms: number): Promise<void> => {
    for (let left = ms; left > 0; left -= 1000) {
      await vi.advanceTimersByTimeAsync(Math.min(1000, left));
    }
  };

  return {
    a,
    b,
    backend,
    handled,
    create(from, body, priority = "routine") {
      const device = byName[from];
      const to = from === "a" ? "b" : "a";
      nextId += 1;
      const result = createMessage(
        { from: device.name, to, body, priority },
        `m${nextId}`,
        now(),
      );
      if (!result.ok) throw new Error(`bad test message: ${result.error}`);
      device.runner.dispatch({ type: "SEND_REQUESTED", message: result.value });
      return result.value;
    },
    setOnline(name, online) {
      byName[name].runner.dispatch(
        online ? { type: "WENT_ONLINE", now: now() } : { type: "WENT_OFFLINE" },
      );
    },
    advance,
    async settle(done, maxMs = 600_000) {
      for (let spent = 0; spent < maxMs; spent += 1000) {
        if (done()) return true;
        await advance(1000);
      }
      return done();
    },
    stop() {
      a.runner.stop();
      b.runner.stop();
      a.transport.setOnline(false);
      b.transport.setOnline(false);
    },
  };
}

let harness: Harness | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_700_000_000_000);
});

afterEach(() => {
  harness?.stop();
  harness = undefined;
  vi.useRealTimers();
});

describe("relay e2e harness", () => {
  it("delivers a message from A to B once and shows it delivered at A", async () => {
    harness = createHarness();
    const h = harness;
    h.setOnline("a", true);
    h.setOnline("b", true);
    const message = h.create("a", "hello");

    const delivered = await h.settle(
      () => h.a.runner.getState().sent.some((m) => m.id === message.id && m.status === "delivered"),
      60_000,
    );

    expect(delivered).toBe(true);
    const inbox = h.b.runner.getState().inbox.filter((m) => m.id === message.id);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.body).toBe("hello");
  });

  it("recovers from injected faults once they stop", async () => {
    const plan = createFaultPlan(["network", "server", "network", "server"]);
    harness = createHarness({ faults: plan.source });
    const h = harness;
    h.setOnline("a", true);
    h.setOnline("b", true);
    const message = h.create("a", "after faults");
    await h.advance(5_000);
    plan.stop();

    const delivered = await h.settle(() =>
      h.a.runner.getState().sent.some((m) => m.id === message.id && m.status === "delivered"),
    );
    expect(delivered).toBe(true);
    expect(h.b.runner.getState().inbox.filter((m) => m.id === message.id)).toHaveLength(1);
  });
});

/**
 * Feature: relay-transport, Property R5
 * **Validates: Requirements 3.1, 3.2, 3.3, 6.2, 9.4, 9.5, 9.6, 10.1, 10.2, 10.3, 10.4, 10.5**
 */
type Step =
  | { readonly type: "create"; readonly from: "a" | "b"; readonly body: string; readonly priority: Priority }
  | { readonly type: "toggle"; readonly device: "a" | "b"; readonly online: boolean }
  | { readonly type: "wait"; readonly ms: number };

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({
    type: fc.constant("create" as const),
    from: fc.constantFrom("a" as const, "b" as const),
    body: fc.stringMatching(/^[a-z0-9]{1,30}$/),
    priority: fc.constantFrom<Priority>("routine", "urgent", "emergency"),
  }),
  fc.record({
    type: fc.constant("toggle" as const),
    device: fc.constantFrom("a" as const, "b" as const),
    online: fc.boolean(),
  }),
  fc.record({
    type: fc.constant("wait" as const),
    ms: fc.integer({ min: 1000, max: 10_000 }),
  }),
);

const faultArb = fc.constantFrom<Fault>("none", "network", "server");

describe("Feature: relay-transport, Property R5", () => {
  it("every message reaches the receiver inbox once and shows delivered at the sender", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(stepArb, { maxLength: 15 }),
        fc.array(faultArb, { maxLength: 30 }),
        async (steps, faults) => {
          const plan = createFaultPlan(faults);
          const h = createHarness({ faults: plan.source });
          try {
            const created: Message[] = [];
            for (const step of steps) {
              if (step.type === "create") created.push(h.create(step.from, step.body, step.priority));
              else if (step.type === "toggle") h.setOnline(step.device, step.online);
              else await h.advance(step.ms);
            }
            plan.stop();
            h.setOnline("a", true);
            h.setOnline("b", true);

            const device = { a: h.a, b: h.b };
            const settled = await h.settle(
              () =>
                created.every((m) =>
                  device[m.from === "a" ? "a" : "b"].runner
                    .getState()
                    .sent.some((s) => s.id === m.id && s.status === "delivered"),
                ),
              3_600_000,
            );
            expect(settled).toBe(true);

            for (const m of created) {
              const sender = device[m.from === "a" ? "a" : "b"].runner.getState();
              const receiver = device[m.to === "a" ? "a" : "b"].runner.getState();
              expect(receiver.inbox.filter((x) => x.id === m.id)).toHaveLength(1);
              expect(sender.sent.find((s) => s.id === m.id)?.status).toBe("delivered");
              expect(receiver.inbox.find((x) => x.id === m.id)?.status).toBe("delivered");
            }
          } finally {
            h.stop();
          }
        },
      ),
    );
  }, 300_000);

  it("a 429 makes send return ok false and the message is sent after the next minute", async () => {
    harness = createHarness({ limit: 1 });
    const h = harness;
    h.a.transport.setOnline(true);
    const envelope = { kind: "HELLO" as const, device: "a" };
    expect(await h.a.transport.send(envelope)).toEqual({ ok: true });
    expect(await h.a.transport.send(envelope)).toEqual({ ok: false });
    await h.advance(60_000);
    expect(await h.a.transport.send(envelope)).toEqual({ ok: true });
    h.a.transport.setOnline(false);

    // Through the engine: the HELLO on going online uses this minute's only send.
    const h2 = createHarness({ limit: 1 });
    try {
      await h.advance(60_000);
      h2.setOnline("a", true);
      const message = h2.create("a", "limited");
      await h2.advance(1_000);
      expect(h2.a.runner.getState().outbox.some((m) => m.id === message.id)).toBe(true);
      const sent = await h2.settle(() =>
        h2.a.runner.getState().sent.some((m) => m.id === message.id),
        180_000,
      );
      expect(sent).toBe(true);
    } finally {
      h2.stop();
    }
  });
});
