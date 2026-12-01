import { useEffect } from "react";
import type { Message } from "../../domain";
import { formatTime } from "../clock";
import { PriorityMarker } from "../components/PriorityMarker";
import { PHRASES, preview, statusWord, waitingText } from "../copy";
import { routeToHash } from "../route";
import { useSnapshot, useStore } from "../useStore";

const leaving = new WeakMap<object, ReturnType<typeof setTimeout>>();

export function Sent() {
  const store = useStore();
  const { state, notice } = useSnapshot();

  // Clear the confirmation text when the user leaves the screen.
  // The clearing waits one tick so React StrictMode's test unmount does not clear it early.
  useEffect(() => {
    const pending = leaving.get(store);
    if (pending !== undefined) {
      clearTimeout(pending);
      leaving.delete(store);
    }
    return () => {
      leaving.set(store, setTimeout(() => {
        leaving.delete(store);
        store.clearNotice();
      }, 0));
    };
  }, [store]);

  const merged: Message[] = [...(state?.outbox ?? []), ...(state?.sent ?? [])];
  merged.sort((a, b) => b.createdAt - a.createdAt);
  const waiting = merged.filter((m) => m.status === "queued").length;

  return (
    <section className="sent">
      <h1 className="visually-hidden">Sent</h1>
      {notice !== null && <p className="sent__notice" role="status">{notice}</p>}
      {waiting > 0 && <p className="sent__waiting">{waitingText(waiting)}</p>}
      {merged.length === 0 ? (
        <p>{PHRASES.nothingSent}</p>
      ) : (
        <ul className="inbox__list">
          {merged.map((m) => (
            <li key={m.id} className="inbox__row" data-message-id={m.id}>
              <a
                className="inbox__link"
                href={routeToHash({ name: "message", id: m.id })}
              >
                <PriorityMarker priority={m.priority} />
                <span className="inbox__from">{m.to}</span>
                <span className="inbox__body">{preview(m.body)}</span>
                <span className="inbox__meta text-muted">
                  <span className="inbox__time">{formatTime(m.createdAt)}</span>
                  {" · "}
                  <span className="inbox__status">{statusWord(m.status)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
