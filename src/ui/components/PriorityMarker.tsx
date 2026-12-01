import type { Priority } from "../../domain";
import { priorityLabel } from "../copy";

function Icon({ priority }: { priority: Priority }) {
  const common = {
    className: "priority-marker__icon",
    width: 16,
    height: 16,
    viewBox: "0 0 16 16",
    "aria-hidden": true,
    focusable: false,
    fill: "currentColor",
  } as const;

  switch (priority) {
    case "emergency":
      // Triangle with a bar and a dot.
      return (
        <svg {...common}>
          <path d="M8 1 L15 14 L1 14 Z" />
          <rect x="7.25" y="5.5" width="1.5" height="4.5" fill="#0d1210" />
          <rect x="7.25" y="11" width="1.5" height="1.5" fill="#0d1210" />
        </svg>
      );
    case "urgent":
      return (
        <svg {...common}>
          <path d="M8 1 L15 8 L8 15 L1 8 Z" />
        </svg>
      );
    case "routine":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="3" />
        </svg>
      );
  }
}

export function PriorityMarker({ priority }: { priority: Priority }) {
  const className =
    priority === "emergency"
      ? "priority-marker priority-marker--emergency text-alert"
      : `priority-marker priority-marker--${priority}`;
  return (
    <span className={className}>
      <Icon priority={priority} />
      <span className="priority-marker__label">{priorityLabel(priority)}</span>
    </span>
  );
}
