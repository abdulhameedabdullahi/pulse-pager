import { useEffect, useRef } from "react";
import { formatTime } from "../clock";
import { PriorityMarker } from "../components/PriorityMarker";
import { PHRASES, statusWord } from "../copy";
import { routeToHash } from "../route";
import { useSnapshot, useStore } from "../useStore";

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

  // Mark the message as read once per id.
  useEffect(() => {
    if (!needsRead || readFor.current.has(id)) return;
    readFor.current.add(id);
    store.markRead(id);
  }, [id, needsRead, store]);

  if (!message) {
    return (
      <section className="detail">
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
      <h1 className="visually-hidden">Message</h1>
      <PriorityMarker priority={message.priority} />
      <dl className="detail__fields">
        <dt>From</dt>
        <dd className="detail__from">{message.from}</dd>
        <dt>To</dt>
        <dd className="detail__to">{message.to}</dd>
        <dt>Status</dt>
        <dd className="detail__status">{statusWord(message.status)}</dd>
      </dl>
      <p className="detail__body">{message.body}</p>

      <h2 className="detail__heading">History</h2>
      <ul className="detail__history">
        {message.history.map((entry, i) => (
          <li key={`${entry.status}-${i}`}>
            <span className="detail__history-status">{statusWord(entry.status)}</span>
            {" · "}
            <span className="detail__history-time">{formatTime(entry.at)}</span>
          </li>
        ))}
      </ul>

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
    </section>
  );
}
