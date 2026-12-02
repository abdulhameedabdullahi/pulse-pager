import { routeToHash } from "../route";
import { useSnapshot, useStore } from "../useStore";

/** Shown when a new emergency message arrives. Pulses in alert red. */
export function EmergencyBanner() {
  const store = useStore();
  const { banner } = useSnapshot();
  if (!banner) return null;

  const open = () => {
    const id = store.openBanner();
    if (id !== null) window.location.hash = routeToHash({ name: "message", id });
  };

  return (
    <div className="emergency-banner" role="alert" aria-live="assertive">
      <svg
        className="emergency-banner__icon"
        width="22"
        height="22"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
        fill="currentColor"
      >
        <path d="M8 1 L15 14 L1 14 Z" />
        <rect x="7.25" y="5.5" width="1.5" height="4.5" fill="#ff5a4f" />
        <rect x="7.25" y="11" width="1.5" height="1.5" fill="#ff5a4f" />
      </svg>
      <span className="emergency-banner__text">
        EMERGENCY from {banner.from}
      </span>
      <button type="button" className="emergency-banner__open" onClick={open}>
        Open
      </button>
    </div>
  );
}
