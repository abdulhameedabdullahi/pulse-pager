import { useEffect } from "react";
import type { Message } from "../../domain";
import { isOverdue } from "../../domain/escalation";
import { formatTime } from "../clock";
import { PriorityMarker } from "../components/PriorityMarker";
import { PHRASES, preview, statusWord, waitingText } from "../copy";
import { useEscalation } from "../escalation";
import { routeToHash } from "../route";
import { useSnapshot, useStore } from "../useStore";

const leaving = new WeakMap<object, ReturnType<typeof setTimeout>>();

export function Sent() {
  const store = useStore();
  const { state, notice } = useSnapshot();
  const { now, timeoutMs } = useEscalation();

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
        <div className="sent--empty">
          <svg
            className="sent--empty__icon"
            width="72" height="72" viewBox="0 0 32 32"
            aria-hidden="true" focusable="false" fill="currentColor"
          >
            <rect x="1" y="4" width="22" height="24" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <rect x="3" y="7" width="18" height="11" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
            <rect x="3" y="22" width="4" height="3" rx="1" fill="currentColor" opacity="0.5" />
            <rect x="9" y="22" width="4" height="3" rx="1" fill="currentColor" opacity="0.5" />
            <rect x="15" y="22" width="4" height="3" rx="1" fill="currentColor" opacity="0.5" />
            {/* Send arrow */}
            <line x1="27" y1="12" x2="27" y2="6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <polyline points="24,9 27,6 30,9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="text-muted" style={{ textAlign: "center", letterSpacing: "0.06em", fontSize: "0.85rem" }}>
            {PHRASES.nothingSent}
          </p>
        </div>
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
                  <span className="inbox__status">{isOverdue(m, now, timeoutMs) ? PHRASES.noAnswer : statusWord(m.status)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
