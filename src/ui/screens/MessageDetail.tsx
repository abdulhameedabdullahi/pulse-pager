import { useEffect, useRef } from "react";
import { formatTime } from "../clock";
import { PriorityMarker } from "../components/PriorityMarker";
import { PHRASES, statusWord } from "../copy";
import type { Status } from "../../domain/types";
import { routeToHash } from "../route";
import { useSnapshot, useStore } from "../useStore";

const STATUS_STEPS: Status[] = ["queued", "sent", "delivered", "read", "acknowledged"];

export function MessageDetail({ id }: { id: string }) {
  const store = useStore();
  const { state } = useSnapshot();
  const readFor = useRef<Set<string>>(new Set());

  const inboxMessage = state?.inbox.find((m) => m.id === id);
  const otherMessage = [...(state?.outbox ?? []), ...(state?.sent ?? [])].find(
    (m) => m.id === id,
  );
  const message = inboxMessage ?? otherMessage;
  const needsRead = inboxMessage?.status === "delivered";

  useEffect(() => {
    if (!needsRead || readFor.current.has(id)) return;
    readFor.current.add(id);
    store.markRead(id);
  }, [id, needsRead, store]);

  const backRoute = inboxMessage
    ? routeToHash({ name: "inbox" })
    : routeToHash({ name: "sent" });
  const backLabel = inboxMessage ? "← Inbox" : "← Sent";

  if (!message) {
    return (
      <section className="detail">
        <a className="detail__back" href={routeToHash({ name: "inbox" })}>
          ← Inbox
        </a>
        <h1>{PHRASES.notFound}</h1>
        <a className="detail__link" href={routeToHash({ name: "inbox" })}>
          Back to inbox
        </a>
      </section>
    );
  }

  const acknowledged = inboxMessage?.status === "acknowledged";

  return (
    <section className="detail">
      <a className="detail__back" href={backRoute}>
        {backLabel}
      </a>

      <div className="detail__priority">
        <PriorityMarker priority={message.priority} />
      </div>

      <dl className="detail__fields">
        <dt>From</dt>
        <dd className="detail__from">{message.from}</dd>
        <dt>To</dt>
        <dd className="detail__to">{message.to}</dd>
        <dt>Status</dt>
        <dd className="detail__status">{statusWord(message.status)}</dd>
        <dt>Sent</dt>
        <dd>{formatTime(message.createdAt)}</dd>
      </dl>

      <p className="detail__body">{message.body}</p>

      {inboxMessage &&
        (acknowledged ? (
          <p className="detail__done">You said: Got it</p>
        ) : (
          <button
            type="button"
            className="detail__ack"
            onClick={() => store.acknowledge(id)}
          >
            Got it
          </button>
        ))}

      <h2 className="detail__heading">Delivery</h2>
      <ul className="detail__timeline" aria-hidden="true">
        {STATUS_STEPS.map((step) => {
          const entry = message.history.find((h) => h.status === step);
          const done = entry !== undefined;
          return (
            <li
              key={step}
              className={`detail__timeline-step${done ? " detail__timeline-step--done" : ""}`}
            >
              <span className="detail__timeline-dot" />
              <span className="detail__timeline-label">
                {statusWord(step)}
                {done && entry.at && (
                  <span className="detail__timeline-time">{formatTime(entry.at)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <ul className="detail__history visually-hidden">
        {message.history.map((entry, i) => (
          <li key={`${entry.status}-${i}`}>
            <span className="detail__history-status">{statusWord(entry.status)}</span>
            {" · "}
            <span className="detail__history-time">{formatTime(entry.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
