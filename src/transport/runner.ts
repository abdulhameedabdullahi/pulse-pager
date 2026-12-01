import { step } from "../sync";
import type { Event, State } from "../sync";
import type { Transport } from "./types";

export interface RunnerOptions {
  /** Called with the latest state for every persist effect. */
  readonly onPersist: (state: State) => void;
  /** The only clock read in the transport and sync layers. */
  readonly now: () => number;
  /** Milliseconds between TICK events. Defaults to 1000. */
  readonly tickMs?: number;
}

export interface Runner {
  dispatch(event: Event): void;
  getState(): State;
  stop(): void;
}

/** Clock-driven glue between a Transport and the pure sync engine. */
export function createRunner(
  transport: Transport,
  initialState: State,
  { onPersist, now, tickMs = 1000 }: RunnerOptions,
): Runner {
  let state = initialState;

  function dispatch(event: Event): void {
    if (event.type === "WENT_ONLINE") transport.setOnline(true);
    if (event.type === "WENT_OFFLINE") transport.setOnline(false);

    const result = step(state, event);
    state = result.state;

    for (const effect of result.effects) {
      if (effect.kind === "persist") {
        onPersist(state);
        continue;
      }
      const { ok } = transport.send(effect.envelope);
      if (effect.envelope.kind === "MESSAGE") {
        dispatch({
          type: "SEND_RESULT",
          id: effect.envelope.message.id,
          ok,
          now: now(),
        });
      }
    }
  }

  transport.onReceive((envelope) =>
    dispatch({ type: "ENVELOPE_RECEIVED", envelope, now: now() }),
  );
  const timer = setInterval(() => dispatch({ type: "TICK", now: now() }), tickMs);

  return {
    dispatch,
    getState: () => state,
    stop: () => clearInterval(timer),
  };
}
