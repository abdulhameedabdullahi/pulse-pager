import { routeToHash } from "../route";
import type { Route } from "../route";
import { useSnapshot } from "../useStore";

type NavName = "inbox" | "compose" | "sent" | "settings";

function InboxIcon() {
  return (
    <svg className="nav__icon" width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true" focusable="false">
      <rect x="1" y="4" width="16" height="11" rx="1" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <polyline points="1,8 9,13 17,8" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ComposeIcon() {
  return (
    <svg className="nav__icon" width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M13 2 L16 5 L7 14 L3 15 L4 11 Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <line x1="11" y1="4" x2="14" y2="7" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function SentIcon() {
  return (
    <svg className="nav__icon" width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true" focusable="false">
      <line x1="9" y1="14" x2="9" y2="4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <polyline points="5,8 9,4 13,8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <line x1="3" y1="14" x2="15" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg className="nav__icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false">
      <circle cx="9" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 1.5 V3.5 M9 14.5 V16.5 M1.5 9 H3.5 M14.5 9 H16.5 M3.6 3.6 L5 5 M13 13 L14.4 14.4 M14.4 3.6 L13 5 M5 13 L3.6 14.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

const ITEMS: ReadonlyArray<{ name: NavName; label: string; Icon: () => JSX.Element }> = [
  { name: "inbox",    label: "Inbox",    Icon: InboxIcon },
  { name: "compose",  label: "Compose",  Icon: ComposeIcon },
  { name: "sent",     label: "Sent",     Icon: SentIcon },
  { name: "settings", label: "Settings", Icon: SettingsIcon },
];

export function Nav({ route }: { route: Route }) {
  const { state } = useSnapshot();
  const unread = state?.inbox.filter((m) => m.status === "delivered").length ?? 0;

  let current: NavName | null;
  if (route.name === "message") {
    const id = route.id;
    if (state?.inbox.some((m) => m.id === id)) current = "inbox";
    else if (
      state?.outbox.some((m) => m.id === id) ||
      state?.sent.some((m) => m.id === id)
    )
      current = "sent";
    else current = null;
  } else {
    current = route.name;
  }

  return (
    <nav className="nav" aria-label="Main">
      <ul className="nav__list">
        {ITEMS.map((item) => (
          <li key={item.name} className="nav__item">
            <a
              className="nav__link"
              href={routeToHash({ name: item.name })}
              aria-current={current === item.name ? "page" : undefined}
            >
              <span className="nav__icon-wrap">
                <item.Icon />
                {item.name === "inbox" && unread > 0 && (
                  <span className="nav__badge" aria-hidden="true">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </span>
              <span className="nav__label">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
