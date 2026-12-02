import { waitingText } from "../copy";
import { useRelay } from "../relayConfig";
import { useSnapshot } from "../useStore";

function PagerIcon() {
  return (
    <svg
      className="top-strip__icon"
      width="28"
      height="20"
      viewBox="0 0 28 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Pager body */}
      <rect x="1" y="2" width="26" height="16" rx="2" stroke="currentColor" strokeWidth="1.4" />
      {/* Screen */}
      <rect x="3" y="4" width="15" height="10" rx="1" stroke="currentColor" strokeWidth="1.1" />
      {/* Screen blips */}
      <line x1="5" y1="7" x2="11" y2="7" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
      <line x1="5" y1="10" x2="9" y2="10" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
      {/* Buttons */}
      <rect x="20" y="5" width="3" height="2.5" rx="0.5" fill="currentColor" />
      <rect x="24" y="5" width="3" height="2.5" rx="0.5" fill="currentColor" />
      <rect x="20" y="10" width="3" height="2.5" rx="0.5" fill="currentColor" />
      <rect x="24" y="10" width="3" height="2.5" rx="0.5" fill="currentColor" />
    </svg>
  );
}

function SignalBars({ online }: { online: boolean }) {
  if (!online) {
    return (
      <span className="top-strip__signal top-strip__signal--offline" aria-label="Offline">
        <svg width="16" height="14" viewBox="0 0 16 14" fill="currentColor" aria-hidden="true" focusable="false">
          {/* Airplane */}
          <path d="M14 7 L4 2 L6 7 L4 12 Z" />
          <line x1="6" y1="7" x2="11" y2="7" stroke="currentColor" strokeWidth="1" />
          <line x1="5" y1="4.5" x2="8" y2="4.5" stroke="currentColor" strokeWidth="1" />
          <line x1="5" y1="9.5" x2="8" y2="9.5" stroke="currentColor" strokeWidth="1" />
        </svg>
        OFFLINE
      </span>
    );
  }
  return (
    <span className="top-strip__signal top-strip__signal--online" aria-label="Online">
      <svg width="18" height="14" viewBox="0 0 18 14" fill="currentColor" aria-hidden="true" focusable="false">
        <rect x="0" y="10" width="4" height="4" />
        <rect x="7" y="6" width="4" height="8" />
        <rect x="14" y="2" width="4" height="12" />
      </svg>
      ONLINE
    </span>
  );
}

export function TopStrip() {
  const { state } = useSnapshot();
  const relay = useRelay();
  if (!state) return null;

  const room = relay?.getRoom() ?? null;
  const isRelay = room !== null && room !== "";
  const isDemoWithRelay = room !== null && room === "";

  const waiting = [...state.outbox, ...state.sent].filter(
    (m) => m.status === "queued",
  ).length;

  return (
    <div className="top-strip" role="status">
      <PagerIcon />
      <span className="top-strip__device">{state.device}</span>
      <SignalBars online={state.online} />
      {isRelay && (
        <span className="top-strip__relay top-strip__relay--active" title={`Room: ${room}`}>
          RELAY
        </span>
      )}
      {isDemoWithRelay && (
        <span className="top-strip__relay">DEMO</span>
      )}
      {waiting > 0 && (
        <span className="top-strip__waiting">
          {waitingText(waiting)}
        </span>
      )}
    </div>
  );
}
