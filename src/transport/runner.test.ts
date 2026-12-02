import { describe, expect, it } from "vitest";
import type { Message } from "../domain";
import type { State } from "../sync";
import { createRunner } from "./runner";
import type { Envelope, Transport } from "./types";

const message: Message = {
  id: "m1",
  from: "a",
  to: "b",
  body: "hello",
  priority: "routine",
  createdAt: 0,
  status: "queued",
  history: [{ status: "queued", at: 0 }],
};

const initial: State = {
  device: "a",
  online: false,
  outbox: [],
  sent: [],
  inbox: [],
  attempts: {},
  nextAt: {},
};

function setup(send: Transport["send"]) {
  const transport: Transport = {
    send,
    onReceive: () => { },
    setOnline: () => { },
    isOnline: () => true,
  };
  const runner = createRunner(transport, initial, {
    onPersist: () => { },
    now: () => 10,
    tickMs: 1_000_000,
  });
  runner.dispatch({ type: "SEND_REQUESTED", message });
  runner.dispatch({ type: "WENT_ONLINE", now: 10 });
  return runner;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("runner with an async transport", () => {
  it("moves the message to sent after an async ok:true", async () => {
    const runner = setup((_e: Envelope) => Promise.resolve({ ok: true }));
    runner.dispatch({ type: "TICK", now: 10 });
    expect(runner.getState().outbox).toHaveLength(1);
    await flush();
    expect(runner.getState().sent.map((m) => m.id)).toEqual(["m1"]);
    expect(runner.getState().outbox).toHaveLength(0);
    runner.stop();
  });

  it("keeps the message waiting after an async ok:false", async () => {
    const runner = setup((e) =>
      e.kind === "MESSAGE" ? Promise.resolve({ ok: false }) : { ok: true },
    );
    runner.dispatch({ type: "TICK", now: 10 });
    await flush();
    expect(runner.getState().outbox).toHaveLength(1);
    expect(runner.getState().attempts["m1"]).toBe(1);
    runner.stop();
  });

  it("treats a rejected promise as ok:false", async () => {
    const runner = setup((e) =>
      e.kind === "MESSAGE" ? Promise.reject(new Error("down")) : { ok: true },
    );
    runner.dispatch({ type: "TICK", now: 10 });
    await flush();
    expect(runner.getState().outbox).toHaveLength(1);
    expect(runner.getState().attempts["m1"]).toBe(1);
    runner.stop();
  });

  it("still handles a plain object result synchronously", () => {
    const runner = setup(() => ({ ok: true }));
    runner.dispatch({ type: "TICK", now: 10 });
    expect(runner.getState().sent).toHaveLength(1);
    runner.stop();
  });
});
