import { orderInbox } from "../../domain";
import type { Message, Priority } from "../../domain";
import { isOverdue, pinOverdue } from "../../domain/escalation";
import { formatTime } from "../clock";
import { NotAcknowledged } from "../components/NotAcknowledged";
import { PriorityMarker } from "../components/PriorityMarker";
import { PHRASES, preview, statusWord } from "../copy";
import { useEscalation } from "../escalation";
import { routeToHash } from "../route";
import { useSnapshot } from "../useStore";

const GROUPS: readonly Priority[] = ["emergency", "urgent", "routine"];

function rowClass(m: Message, overdue: boolean): string {
  const unread = m.status === "delivered" ? " inbox__row--unread" : "";
  const late = overdue ? " inbox__row--overdue" : "";
  return `inbox__row inbox__row--${m.priority}${unread}${late}`;
}

export function Inbox() {
  const { state } = useSnapshot();
  const { now, timeoutMs } = useEscalation();
  const inbox = state?.inbox ?? [];

  const ordered = orderInbox(inbox);
  const messages: readonly Message[] = pinOverdue(
    ordered.ok ? ordered.value : inbox,
    now,
    timeoutMs,
  );

  if (messages.length === 0) {
    return (
      <section className="inbox inbox--empty">
        <h1 className="visually-hidden">Inbox</h1>
        <svg
          className="inbox--empty__icon"
          width="72" height="72" viewBox="0 0 32 32"
          aria-hidden="true" focusable="false" fill="currentColor"
        >
          <rect x="1" y="4" width="22" height="24" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <rect x="3" y="7" width="18" height="11" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
          <line x1="6" y1="11" x2="8" y2="11" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <line x1="10" y1="9" x2="12" y2="13" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <line x1="12" y1="13" x2="14" y2="11" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <line x1="14" y1="11" x2="18" y2="11" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
          <rect x="3" y="22" width="4" height="3" rx="1" fill="currentColor" opacity="0.5" />
          <rect x="9" y="22" width="4" height="3" rx="1" fill="currentColor" opacity="0.5" />
          <rect x="15" y="22" width="4" height="3" rx="1" fill="currentColor" opacity="0.5" />
          {/* Signal-off arcs */}
          <path d="M 25 10 Q 28 12 25 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
          <path d="M 25 10 L 25 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="1 2" opacity="0.4" />
        </svg>
        <p className="text-muted" style={{ textAlign: "center", letterSpacing: "0.06em", fontSize: "0.85rem" }}>
          {PHRASES.noAlerts}
        </p>
      </section>
    );
  }

  return (
    <section className="inbox">
      <h1 className="visually-hidden">Inbox</h1>
      {GROUPS.map((priority) => {
        const group = messages.filter((m) => m.priority === priority);
        if (group.length === 0) return null;
        return (
          <section key={priority} className="inbox__group">
            <h2 className="inbox__heading">
              <PriorityMarker priority={priority} />
            </h2>
            <ul className="inbox__list">
              {group.map((m) => {
                const overdue = isOverdue(m, now, timeoutMs);
                return (
                  <li key={m.id} className={rowClass(m, overdue)} data-message-id={m.id}>
                    <a
                      className="inbox__link"
                      href={routeToHash({ name: "message", id: m.id })}
                    >
                      {overdue && (
                        <span className="inbox__overdue-header">
                          <PriorityMarker priority="emergency" />
                          <NotAcknowledged />
                        </span>
                      )}
                      <span className="inbox__from">{m.from}</span>
                      <span className="inbox__body">{preview(m.body)}</span>
                      <span className="inbox__meta">
                        <span className="inbox__time">{formatTime(m.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inbox__status">{statusWord(m.status)}</span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
