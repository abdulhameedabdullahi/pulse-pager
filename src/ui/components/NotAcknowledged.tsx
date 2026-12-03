import { PHRASES } from "../copy";

/** Label for an emergency that nobody has answered. Icon plus words, never colour alone. */
export function NotAcknowledged() {
  return (
    <span className="not-ack">
      <svg
        className="not-ack__icon"
        width={14}
        height={14}
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
      >
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.5 V8.5 L10.5 10" />
      </svg>
      <span className="not-ack__label">{PHRASES.notAcknowledged}</span>
    </span>
  );
}
