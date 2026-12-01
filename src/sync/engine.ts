import {
  advanceStatus,
  drainOrder,
  nextRetryAt,
  receive,
  STATUS_ORDER,
} from "../domain";
import type { Message } from "../domain";
import type { Event, State, StepResult } from "./types";

const MAX_TRANSMITS_PER_TICK = 20;

/**
 * Pure reducer: decides the next state and the effects for one event.
 * Never reads the clock, never mutates its inputs.
 * Events not handled yet return the state unchanged with no effects.
 */
export function step(state: State, event: Event): StepResult {
  switch (event.type) {
    case "SEND_REQUESTED": {
      // `online` is deliberately not read: queueing works the same either way.
      const { message } = event;
      return {
        state: {
          ...state,
          outbox: [...state.outbox, message],
          nextAt: { ...state.nextAt, [message.id]: message.createdAt },
        },
        effects: [{ kind: "persist" }],
      };
    }
    case "WENT_ONLINE":
      return {
        state: { ...state, online: true },
        effects: [
          {
            kind: "transmit",
            envelope: { kind: "HELLO", device: state.device },
          },
        ],
      };
    case "WENT_OFFLINE":
      return { state: { ...state, online: false }, effects: [] };
    case "TICK": {
      if (!state.online) return { state, effects: [] };
      // nextAt and attempts are left alone: only SEND_RESULT and HELLO change them.
      const due = [...state.outbox, ...state.sent].filter((m) => {
        const next = state.nextAt[m.id];
        return (
          (m.status === "queued" || m.status === "sent") &&
          next !== undefined &&
          next <= event.now
        );
      });
      const ordered = drainOrder(due);
      if (!ordered.ok) return { state, effects: [] };
      return {
        state,
        effects: ordered.value
          .slice(0, MAX_TRANSMITS_PER_TICK)
          .map((message) => ({
            kind: "transmit" as const,
            envelope: { kind: "MESSAGE" as const, message },
          })),
      };
    }
    case "SEND_RESULT": {
      const { id, now } = event;
      const inOutbox = state.outbox.find((m) => m.id === id);
      const inSent = inOutbox ? undefined : state.sent.find((m) => m.id === id);
      if (!inOutbox && !inSent) return { state, effects: [] };

      const attempts = state.attempts[id] ?? 0;

      if (!event.ok) {
        // Failed send: stay where we are, count the attempt, wait longer.
        const newAttempts = attempts + 1;
        const retryAt = nextRetryAt(newAttempts, now);
        if (!retryAt.ok) return { state, effects: [] };
        return {
          state: {
            ...state,
            attempts: { ...state.attempts, [id]: newAttempts },
            nextAt: { ...state.nextAt, [id]: retryAt.value },
          },
          effects: [],
        };
      }

      const retryAt = nextRetryAt(attempts, now);
      if (!retryAt.ok) return { state, effects: [] };
      const nextAt = { ...state.nextAt, [id]: retryAt.value };

      if (inSent) {
        // Late confirmation of a resend: status is already "sent" or later.
        return { state: { ...state, nextAt }, effects: [] };
      }

      const advanced = advanceStatus(inOutbox as Message, "sent", now);
      if (!advanced.ok) return { state, effects: [] };
      return {
        state: {
          ...state,
          outbox: state.outbox.filter((m) => m.id !== id),
          sent: [...state.sent, advanced.value],
          nextAt,
        },
        effects: [],
      };
    }
    case "ENVELOPE_RECEIVED": {
      const { envelope, now } = event;
      if (envelope.kind === "STATUS") {
        const current = state.sent.find((m) => m.id === envelope.id);
        if (!current) return { state, effects: [] };
        // Only a strictly later status is applied. Anything else is ignored.
        if (
          STATUS_ORDER.indexOf(envelope.status) <=
          STATUS_ORDER.indexOf(current.status)
        ) {
          return { state, effects: [] };
        }
        const advanced = advanceStatus(current, envelope.status, now);
        // A jump the domain rejects is ignored too, with no error.
        if (!advanced.ok) return { state, effects: [] };
        return {
          state: {
            ...state,
            sent: state.sent.map((m) => (m.id === envelope.id ? advanced.value : m)),
          },
          effects: [{ kind: "persist" }],
        };
      }
      if (envelope.kind === "HELLO") {
        // The sender of the hello is back: make its waiting messages due now.
        const nextAt: Record<string, number> = { ...state.nextAt };
        for (const m of [...state.outbox, ...state.sent]) {
          if (m.to === envelope.device) nextAt[m.id] = now;
        }
        return { state: { ...state, nextAt }, effects: [] };
      }
      if (envelope.kind !== "MESSAGE") return { state, effects: [] };
      const { message } = envelope;
      if (message.to !== state.device) return { state, effects: [] };
      const received = receive(state.inbox, message, now);
      if (!received.ok) return { state, effects: [] };
      // A duplicate keeps the inbox as is but is still confirmed as delivered.
      return {
        state: { ...state, inbox: received.value.inbox },
        effects: [
          {
            kind: "transmit",
            envelope: {
              kind: "STATUS",
              id: message.id,
              status: "delivered",
              at: now,
            },
          },
        ],
      };
    }
    case "USER_READ":
    case "USER_ACK": {
      const { id, now } = event;
      const target = event.type === "USER_READ" ? "read" : "acknowledged";
      const current = state.inbox.find((m) => m.id === id);
      if (!current) return { state, effects: [] };
      // From "delivered", the domain adds "read" before "acknowledged" itself.
      // A repeat or backward move is rejected and leaves the state unchanged.
      const advanced = advanceStatus(current, target, now);
      if (!advanced.ok) return { state, effects: [] };
      return {
        state: {
          ...state,
          inbox: state.inbox.map((m) => (m.id === id ? advanced.value : m)),
        },
        effects: [
          {
            kind: "transmit",
            envelope: { kind: "STATUS", id, status: target, at: now },
          },
          { kind: "persist" },
        ],
      };
    }
    default:
      return { state, effects: [] };
  }
}
