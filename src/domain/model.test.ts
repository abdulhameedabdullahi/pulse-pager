import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ReferenceModel } from "../test-utils/referenceModel";
import { arbBody, arbPriority } from "../test-utils/arbitraries";
import { advanceStatus } from "./advanceStatus";
import { createMessage } from "./createMessage";
import { receive } from "./receive";
import type { Message, Status } from "./types";

/** The real side: an outbox, an inbox, and counters for ids and time. */
class Real {
  outbox: Message[] = [];
  inbox: Message[] = [];
  private nextId = 0;
  private clock = 0;

  now(): number {
    return ++this.clock;
  }

  newId(): string {
    return `msg-${this.nextId++}`;
  }

  /** The id at a position, wrapping around. Undefined when there are no messages. */
  pick(index: number): string | undefined {
    if (this.outbox.length === 0) return undefined;
    return this.outbox[index % this.outbox.length]?.id;
  }

  /** A message is seen by its inbox copy once it has been received. */
  status(id: string): Status | undefined {
    const copy = this.inbox.find((m) => m.id === id) ?? this.outbox.find((m) => m.id === id);
    return copy?.status;
  }

  advanceOutbox(id: string, next: Status): void {
    this.outbox = this.outbox.map((m) => {
      if (m.id !== id) return m;
      const r = advanceStatus(m, next, this.now());
      return r.ok ? r.value : m;
    });
  }

  advanceInbox(id: string, next: Status): void {
    this.inbox = this.inbox.map((m) => {
      if (m.id !== id) return m;
      const r = advanceStatus(m, next, this.now());
      return r.ok ? r.value : m;
    });
  }
}

type Cmd = fc.Command<ReferenceModel, Real>;

function check(m: ReferenceModel, r: Real): void {
  expect(r.outbox.map((x) => x.id).sort()).toEqual(m.ids().sort());
  for (const id of m.ids()) expect(r.status(id)).toBe(m.status(id));
  // Receiving the same id twice never gives two inbox messages.
  const inboxIds = r.inbox.map((x) => x.id);
  expect(new Set(inboxIds).size).toBe(inboxIds.length);
}

class CreateCmd implements Cmd {
  constructor(
    readonly body: string,
    readonly priority: string,
  ) {}
  check = () => true;
  run(m: ReferenceModel, r: Real): void {
    const id = r.newId();
    const res = createMessage(
      { from: "a", to: "b", body: this.body, priority: this.priority },
      id,
      r.now(),
    );
    // Only valid input is generated, so creation must succeed.
    expect(res.ok).toBe(true);
    if (res.ok) {
      r.outbox = [...r.outbox, res.value];
      m.create(id);
    }
    check(m, r);
  }
  toString = () => `create(${JSON.stringify(this.body)}, ${this.priority})`;
}

class SendCmd implements Cmd {
  constructor(readonly index: number) {}
  check = () => true;
  run(m: ReferenceModel, r: Real): void {
    const id = r.pick(this.index);
    if (id !== undefined) {
      r.advanceOutbox(id, "sent");
      m.send(id);
    }
    check(m, r);
  }
  toString = () => `send(${this.index})`;
}

class ReceiveCmd implements Cmd {
  constructor(readonly index: number) {}
  check = () => true;
  run(m: ReferenceModel, r: Real): void {
    const id = r.pick(this.index);
    if (id !== undefined) {
      // Transport rule: only a message that has left the device arrives.
      // The outbox copy is passed even if already received, to try a repeat.
      const sent = r.outbox.find((x) => x.id === id);
      if (sent !== undefined && sent.status !== "queued") {
        const res = receive(r.inbox, sent, r.now());
        expect(res.ok).toBe(true);
        if (res.ok) r.inbox = [...res.value.inbox];
      }
      m.receive(id);
    }
    check(m, r);
  }
  toString = () => `receive(${this.index})`;
}

class ReadCmd implements Cmd {
  constructor(readonly index: number) {}
  check = () => true;
  run(m: ReferenceModel, r: Real): void {
    const id = r.pick(this.index);
    if (id !== undefined) {
      r.advanceInbox(id, "read");
      m.read(id);
    }
    check(m, r);
  }
  toString = () => `read(${this.index})`;
}

class AcknowledgeCmd implements Cmd {
  constructor(readonly index: number) {}
  check = () => true;
  run(m: ReferenceModel, r: Real): void {
    const id = r.pick(this.index);
    if (id !== undefined) {
      r.advanceInbox(id, "acknowledged");
      m.acknowledge(id);
    }
    check(m, r);
  }
  toString = () => `acknowledge(${this.index})`;
}

const arbValidBody = arbBody.filter((b) => {
  const n = b.trim().length;
  return n >= 1 && n <= 140;
});
const arbIndex = fc.nat(20);

const arbCommands = fc.commands(
  [
    fc.tuple(arbValidBody, arbPriority).map(([b, p]) => new CreateCmd(b, p)),
    arbIndex.map((i) => new SendCmd(i)),
    arbIndex.map((i) => new ReceiveCmd(i)),
    arbIndex.map((i) => new ReadCmd(i)),
    arbIndex.map((i) => new AcknowledgeCmd(i)),
  ],
  { maxCommands: 60 },
);

describe("P7 model-based: domain agrees with the reference model", () => {
  /** **Validates: Requirements 1.5, 2.1, 2.2, 2.3, 3.1, 4.1, 4.2, 4.3** */
  it("every message status matches the model after every command", () => {
    fc.assert(
      fc.property(arbCommands, (cmds) => {
        fc.modelRun(() => ({ model: new ReferenceModel(), real: new Real() }), cmds);
      }),
      { numRuns: 100 },
    );
  });
});
