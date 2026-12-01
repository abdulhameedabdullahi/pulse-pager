import { routeToHash } from "../route";
import type { Route } from "../route";
import { useSnapshot } from "../useStore";

type NavName = "inbox" | "compose" | "sent" | "settings";

const ITEMS: ReadonlyArray<{ name: NavName; label: string }> = [
  { name: "inbox", label: "Inbox" },
  { name: "compose", label: "Compose" },
  { name: "sent", label: "Sent" },
  { name: "settings", label: "Settings" },
];

export function Nav({ route }: { route: Route }) {
  const { state } = useSnapshot();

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
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
