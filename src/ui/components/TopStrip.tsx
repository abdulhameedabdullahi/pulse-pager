import { waitingText } from "../copy";
import { useSnapshot } from "../useStore";

export function TopStrip() {
  const { state } = useSnapshot();
  if (!state) return null;

  const waiting = [...state.outbox, ...state.sent].filter(
    (m) => m.status === "queued",
  ).length;

  return (
    <div className="top-strip" role="status">
      <span className="top-strip__device">{state.device}</span>
      <span className="top-strip__link">{state.online ? "ONLINE" : "OFFLINE"}</span>
      {waiting > 0 ? (
        <span className="top-strip__waiting">{waitingText(waiting)}</span>
      ) : null}
    </div>
  );
}
