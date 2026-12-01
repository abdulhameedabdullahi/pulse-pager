import { useEffect, useState } from "react";
import { BroadcastTransport } from "../transport/broadcast";
import { EmergencyBanner } from "./components/EmergencyBanner";
import { FirstRun } from "./components/FirstRun";
import { Nav } from "./components/Nav";
import { TopStrip } from "./components/TopStrip";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { Compose } from "./screens/Compose";
import { Inbox } from "./screens/Inbox";
import { MessageDetail } from "./screens/MessageDetail";
import { Sent } from "./screens/Sent";
import { Settings } from "./screens/Settings";
import { createStore } from "./store";
import type { Services, Store } from "./store";
import { createAlerter, trackInteraction } from "./sound";
import { openTabDb } from "./tabDb";
import { StoreContext, useSnapshot } from "./useStore";
import { useRoute } from "./route";
import type { Route } from "./route";

export interface AppProps {
  /** Fakes for tests. When missing, App builds the real ones. */
  services?: Services;
  /** Called with each Store the app creates. Used by tests. */
  onStore?: (store: Store) => void;
}

async function buildServices(): Promise<Services> {
  return {
    transport: new BroadcastTransport(),
    db: await openTabDb(),
    alerter: createAlerter(),
  };
}

const LOADING_TEXT = "Loading…";
const STORAGE_FAILED_TEXT = "Pulse could not open its saved messages. Reload to try again.";

export function App({ services, onStore }: AppProps = {}) {
  const [store, setStore] = useState<Store | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let created: Store | null = null;
    const stopTracking = trackInteraction();

    async function boot(): Promise<void> {
      let resolved: Services;
      try {
        resolved = services ?? (await buildServices());
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      if (cancelled) return;
      created = createStore(resolved);
      onStore?.(created);
      setStore(created);
      await created.start();
    }

    void boot();
    return () => {
      cancelled = true;
      stopTracking();
      created?.dispose();
      setStore(null);
    };
    // The services and callback are read once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) return <p className="app__loading" role="alert">{STORAGE_FAILED_TEXT}</p>;
  if (!store) return <p className="app__loading">{LOADING_TEXT}</p>;

  return (
    <StoreContext.Provider value={store}>
      <Shell />
    </StoreContext.Provider>
  );
}

function Shell() {
  const { phase } = useSnapshot();
  const route = useRoute();

  if (phase === "loading") return <p className="app__loading">{LOADING_TEXT}</p>;
  if (phase === "first-run") return <FirstRun />;

  return (
    <div className="app">
      <TopStrip />
      <EmergencyBanner />
      <UpdatePrompt />
      <Nav route={route} />
      <main className="app__main">
        <Screen route={route} />
      </main>
    </div>
  );
}

// Placeholder screens. Later tasks replace each one.
function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "inbox":
      return <Inbox />;
    case "compose":
      return <Compose />;
    case "sent":
      return <Sent />;
    case "settings":
      return <Settings />;
    case "message":
      return <MessageDetail id={route.id} />;
  }
}
