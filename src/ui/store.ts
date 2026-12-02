import { createMessage } from "../domain";
import type { Message, Priority } from "../domain";
import { loadState, saveState } from "../storage/state";
import type { PulseDatabase } from "../storage/db";
import type { State } from "../sync";
import { createRunner } from "../transport/runner";
import type { Runner } from "../transport/runner";
import type { Transport } from "../transport/types";
import { newId, now } from "./clock";
import { composeError, PHRASES } from "./copy";
import type { RelayConfig } from "./relayConfig";

/** Raises an alert for a new emergency message. sound.ts provides the real one. */
export interface Alerter {
  notify(message: Message): void;
}

export interface Services {
  transport: Transport;
  db: PulseDatabase;
  alerter: Alerter;
  tickMs?: number;
  relay?: RelayConfig;
}

export interface Snapshot {
  phase: "loading" | "first-run" | "ready";
  state: State | null;
  banner: { id: string; from: string } | null;
  notice: string | null;
}

export type SendResult =
  | { ok: true; id: string; notice: string }
  | { ok: false; message: string };

export interface Store {
  getSnapshot(): Snapshot;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  finishFirstRun(name: string): { ok: true } | { ok: false; message: string };
  send(input: { to: string; body: string; priority: Priority }): SendResult;
  markRead(id: string): void;
  acknowledge(id: string): void;
  setAirplane(on: boolean): void;
  openBanner(): string | null;
  clearNotice(): void;
  dispose(): void;
}

const POLL_MS = 250;
const MAX_NAME_LENGTH = 20;

const EMPTY_STATE: State = {
  device: "",
  online: false,
  outbox: [],
  sent: [],
  inbox: [],
  attempts: {},
  nextAt: {},
};

export function createStore(services: Services): Store {
  const { transport, db, alerter, tickMs } = services;

  let snapshot: Snapshot = {
    phase: "loading",
    state: null,
    banner: null,
    notice: null,
  };
  const listeners = new Set<() => void>();
  let runner: Runner | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;
  let lastState: State | null = null;
  let lastSerialized: string | null = null;
  let seenInbox = new Set<string>();
  let disposed = false;

  function setSnapshot(patch: Partial<Snapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const listener of [...listeners]) listener();
  }

  /** Saves and publishes the Runner state when it has changed. */
  function refresh(): void {
    if (!runner) return;
    const next = runner.getState();
    if (next === lastState) return;
    lastState = next;
    const serialized = JSON.stringify(next);
    if (serialized === lastSerialized) return;
    lastSerialized = serialized;

    try {
      saveState(db, next);
    } catch {
      // Keep working with the in-memory state.
    }

    let banner = snapshot.banner;
    for (const message of next.inbox) {
      if (seenInbox.has(message.id)) continue;
      seenInbox.add(message.id);
      if (message.priority !== "emergency") continue;
      banner = { id: message.id, from: message.from };
      try {
        alerter.notify(message);
      } catch {
        // An alert that cannot play must not stop the app.
      }
    }
    setSnapshot({ state: next, banner });
  }

  function startRunner(initial: State): Runner {
    lastState = initial;
    const created = createRunner(transport, initial, {
      onPersist: refresh,
      now,
      ...(tickMs !== undefined ? { tickMs } : {}),
    });
    runner = created;
    poll = setInterval(refresh, POLL_MS);
    return created;
  }

  async function start(): Promise<void> {
    let loaded: State;
    try {
      loaded = await loadState(db);
    } catch {
      loaded = EMPTY_STATE;
    }
    if (disposed) return;

    if (loaded.device === "") {
      setSnapshot({ phase: "first-run", state: loaded });
      return;
    }

    seenInbox = new Set(loaded.inbox.map((m) => m.id));
    lastSerialized = JSON.stringify(loaded);
    const started = startRunner(loaded);
    transport.setOnline(loaded.online);
    setSnapshot({ phase: "ready", state: loaded });
    if (loaded.online) started.dispatch({ type: "WENT_ONLINE", now: now() });
    refresh();
  }

  function finishFirstRun(
    name: string,
  ): { ok: true } | { ok: false; message: string } {
    const device = name.trim();
    if (device.length === 0) return { ok: false, message: PHRASES.noName };
    if (device.length > MAX_NAME_LENGTH) {
      return { ok: false, message: PHRASES.nameTooLong };
    }
    if (runner || disposed) return { ok: true };

    const initial: State = { ...EMPTY_STATE, device };
    seenInbox = new Set();
    lastSerialized = null;
    const started = startRunner(initial);
    setSnapshot({ phase: "ready", state: initial });
    started.dispatch({ type: "WENT_ONLINE", now: now() });
    // WENT_ONLINE has no persist effect, so save the name here if refresh did not.
    refresh();
    return { ok: true };
  }

  function send(input: {
    to: string;
    body: string;
    priority: Priority;
  }): SendResult {
    if (!runner) return { ok: false, message: composeError("BAD_TRANSITION") };
    const current = runner.getState();
    const to = input.to.trim();
    if (to === "") return { ok: false, message: composeError("NO_RECIPIENT") };

    const id = newId();
    const created = createMessage(
      { from: current.device, to, body: input.body, priority: input.priority },
      id,
      now(),
    );
    if (!created.ok) return { ok: false, message: composeError(created.error) };

    runner.dispatch({ type: "SEND_REQUESTED", message: created.value });
    if (runner.getState().online) runner.dispatch({ type: "TICK", now: now() });

    const after = runner.getState();
    const stored = [...after.outbox, ...after.sent].find((m) => m.id === id);
    const notice =
      stored && stored.status !== "queued" ? PHRASES.sentNow : PHRASES.savedOffline;
    refresh();
    setSnapshot({ notice });
    return { ok: true, id, notice };
  }

  function markRead(id: string): void {
    if (!runner) return;
    const message = runner.getState().inbox.find((m) => m.id === id);
    if (!message || message.status !== "delivered") return;
    runner.dispatch({ type: "USER_READ", id, now: now() });
    refresh();
  }

  function acknowledge(id: string): void {
    if (!runner) return;
    runner.dispatch({ type: "USER_ACK", id, now: now() });
    refresh();
  }

  function setAirplane(on: boolean): void {
    if (!runner) return;
    if (on) {
      runner.dispatch({ type: "WENT_OFFLINE" });
    } else {
      runner.dispatch({ type: "WENT_ONLINE", now: now() });
    }
    transport.setOnline(!on);
    refresh();
  }

  function openBanner(): string | null {
    const banner = snapshot.banner;
    if (!banner) return null;
    setSnapshot({ banner: null });
    return banner.id;
  }

  function clearNotice(): void {
    if (snapshot.notice === null) return;
    setSnapshot({ notice: null });
  }

  function dispose(): void {
    disposed = true;
    if (poll !== null) clearInterval(poll);
    poll = null;
    runner?.stop();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    finishFirstRun,
    send,
    markRead,
    acknowledge,
    setAirplane,
    openBanner,
    clearNotice,
    dispose,
  };
}
