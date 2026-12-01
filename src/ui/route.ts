import { useEffect, useState } from "react";

export type Route =
  | { name: "inbox" }
  | { name: "compose" }
  | { name: "sent" }
  | { name: "settings" }
  | { name: "message"; id: string };

const INBOX: Route = { name: "inbox" };
const MESSAGE_PREFIX = "#/message/";

/** Returns null when the hash is not a known route. */
function matchHash(hash: string): Route | null {
  switch (hash) {
    case "#/inbox":
      return { name: "inbox" };
    case "#/compose":
      return { name: "compose" };
    case "#/sent":
      return { name: "sent" };
    case "#/settings":
      return { name: "settings" };
  }
  if (hash.startsWith(MESSAGE_PREFIX)) {
    const raw = hash.slice(MESSAGE_PREFIX.length);
    if (raw === "") return null;
    try {
      return { name: "message", id: decodeURIComponent(raw) };
    } catch {
      return null;
    }
  }
  return null;
}

export function parseHash(hash: string): Route {
  return matchHash(hash) ?? INBOX;
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case "message":
      return MESSAGE_PREFIX + encodeURIComponent(route.id);
    default:
      return `#/${route.name}`;
  }
}

function readRoute(): Route {
  const hash = window.location.hash;
  if (matchHash(hash) === null) {
    window.history.replaceState(null, "", "#/inbox");
    return INBOX;
  }
  return parseHash(hash);
}

export function useRoute(): Route {
  const [hash, setHash] = useState<string>(() => {
    readRoute();
    return window.location.hash;
  });

  useEffect(() => {
    const onChange = () => {
      readRoute();
      setHash(window.location.hash);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return parseHash(hash);
}
