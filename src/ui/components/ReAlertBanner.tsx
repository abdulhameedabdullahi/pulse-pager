import { PHRASES } from "../copy";
import { useEscalation } from "../escalation";
import { routeToHash } from "../route";
import { useSnapshot } from "../useStore";

/**
 * Reminder for an emergency nobody has answered. It shares the banner's screen
 * position, so it shows only while the new-emergency banner is empty.
 */
export function ReAlertBanner() {
  const { reAlert, dismissReAlert } = useEscalation();
  const { banner } = useSnapshot();
  if (!reAlert || banner) return null;

  const open = () => {
    const id = reAlert.id;
    dismissReAlert();
    window.location.hash = routeToHash({ name: "message", id });
  };

  return (
    <div
      key={reAlert.count}
      className="emergency-banner emergency-banner--reminder"
      role="alert"
      aria-live="assertive"
    >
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
      <span className="emergency-banner__text">{PHRASES.stillWaiting(reAlert.from)}</span>
      <button type="button" className="emergency-banner__open" onClick={open}>
        Open
      </button>
    </div>
  );
}
