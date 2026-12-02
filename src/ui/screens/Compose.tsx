import { useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { createMessage } from "../../domain";
import type { Priority } from "../../domain";
import { PriorityMarker } from "../components/PriorityMarker";
import { composeError, PHRASES } from "../copy";
import { routeToHash } from "../route";
import { useSnapshot, useStore } from "../useStore";

const PRIORITIES: readonly { value: Priority; label: string }[] = [
  { value: "routine",   label: "Routine" },
  { value: "urgent",    label: "Urgent" },
  { value: "emergency", label: "Emergency" },
];

const MAX_LENGTH = 140;

export function Compose() {
  const store = useStore();
  const { state } = useSnapshot();
  const [to, setTo] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<Priority>("routine");
  const [sendError, setSendError] = useState("");
  const toId = useId();
  const bodyId = useId();
  const hintId = useId();
  const groupLabelId = useId();
  const radios = useRef<(HTMLButtonElement | null)[]>([]);

  const trimmedTo = to.trim();
  const length = body.trim().length;
  const remaining = MAX_LENGTH - length;
  const check = createMessage({ from: "", to: trimmedTo, body, priority }, "check", 0);
  const bodyHint = check.ok ? "" : composeError(check.error);
  const toHint = trimmedTo === "" ? PHRASES.noRecipient : "";
  const canSend = check.ok && trimmedTo !== "";
  const isOffline = state !== null && !state.online;

  const counterClass =
    remaining < 0
      ? "compose__counter compose__counter--over"
      : remaining <= 20
        ? "compose__counter compose__counter--warn"
        : "compose__counter";

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!canSend) return;
    const result = store.send({ to: trimmedTo, body, priority });
    if (!result.ok) {
      setSendError(result.message);
      return;
    }
    setSendError("");
    setTo("");
    setBody("");
    setPriority("routine");
    window.location.hash = routeToHash({ name: "sent" });
  }

  function onRadioKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (index + 1) % PRIORITIES.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (index + PRIORITIES.length - 1) % PRIORITIES.length;
    } else {
      return;
    }
    event.preventDefault();
    const target = PRIORITIES[next];
    if (!target) return;
    setPriority(target.value);
    radios.current[next]?.focus();
  }

  return (
    <section className="compose">
      <h1>Compose</h1>
      <form onSubmit={onSubmit} noValidate>
        <div className="compose__field">
          <label htmlFor={toId}>To</label>
          <input
            id={toId}
            type="text"
            value={to}
            autoComplete="off"
            placeholder="Device name…"
            onChange={(e) => { setTo(e.target.value); }}
          />
        </div>

        <div className="compose__field">
          <label htmlFor={bodyId}>Message</label>
          <textarea
            id={bodyId}
            rows={4}
            value={body}
            aria-describedby={hintId}
            placeholder="Up to 140 characters…"
            onChange={(e) => { setBody(e.target.value); }}
          />
          <p className={counterClass} id={hintId}>
            {length} / {MAX_LENGTH}
          </p>
        </div>

        <div className="compose__field">
          <span id={groupLabelId}>Priority</span>
          <div
            className="compose__priorities"
            role="radiogroup"
            aria-labelledby={groupLabelId}
          >
            {PRIORITIES.map((p, index) => {
              const selected = p.value === priority;
              return (
                <button
                  key={p.value}
                  ref={(el) => { radios.current[index] = el; }}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={p.label}
                  tabIndex={selected ? 0 : -1}
                  className={
                    selected
                      ? `compose__priority compose__priority--${p.value} compose__priority--selected`
                      : "compose__priority"
                  }
                  onClick={() => { setPriority(p.value); }}
                  onKeyDown={(e) => { onRadioKey(e, index); }}
                >
                  <PriorityMarker priority={p.value} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="compose__hints" aria-live="polite">
          {isOffline && (
            <p className="compose__offline-hint">
              ✈ Offline — alert will send when signal returns.
            </p>
          )}
          {toHint !== "" && <p className="text-muted">{toHint}</p>}
          {bodyHint !== "" && <p className="text-muted">{bodyHint}</p>}
          {sendError !== "" && (
            <p role="alert" className="text-alert">
              {sendError}
            </p>
          )}
        </div>

        <button type="submit" className="compose__send" disabled={!canSend}>
          Send
        </button>
      </form>
    </section>
  );
}
