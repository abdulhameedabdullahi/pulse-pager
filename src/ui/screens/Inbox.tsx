import { orderInbox } from "../../domain";
import type { Message, Priority } from "../../domain";
import { formatTime } from "../clock";
import { PriorityMarker } from "../components/PriorityMarker";
import { PHRASES, preview, statusWord } from "../copy";
import { routeToHash } from "../route";
import { useSnapshot } from "../useStore";

const GROUPS: readonly Priority[] = ["emergency", "urgent", "routine"];

export function Inbox() {
  const { state } = useSnapshot();
  const inbox = state?.inbox ?? [];

  const ordered = orderInbox(inbox);
  const messages: readonly Message[] = ordered.ok ? ordered.value : inbox;

  if (messages.length === 0) {
    return (
      <section className="inbox"><h1 className="visually-hidden">Inbox</h1>
        <p>{PHRASES.noAlerts}</p>
      </section>
    );
  }

  return (
    <section className="inbox"><h1 className="visually-hidden">Inbox</h1>
      {GROUPS.map((priority) => {
        const group = messages.filter((m) => m.priority === priority);
        if (group.length === 0) return null;
        return (
          <section key={priority} className="inbox__group">
            <h2 className="inbox__heading">
              <PriorityMarker priority={priority} />
            </h2>
            <ul className="inbox__list">
              {group.map((m) => (
                <li key={m.id} className="inbox__row" data-message-id={m.id}>
                  <a
                    className="inbox__link"
                    href={routeToHash({ name: "message", id: m.id })}
                  >
                    <span className="inbox__from">{m.from}</span>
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
          </section>
        );
      })}
    </section>
  );
}
