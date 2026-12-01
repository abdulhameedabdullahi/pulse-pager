// Test helper. Not imported by the app, so it is not part of the bundle.
import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import type { Message } from "../domain";
import type { PulseDatabase } from "../storage/db";
import { createFakeLink, seededRng } from "../test-utils/fakeTransport";
import type { FakeEndpoint } from "../test-utils/fakeTransport";
import { App } from "./App";
import { overrideClock } from "./clock";
import type { Alerter, Services, Store } from "./store";
import { openTabDb } from "./tabDb";

export interface RecordingAlerter extends Alerter {
  readonly notified: Message[];
}

export function createRecordingAlerter(): RecordingAlerter {
  const notified: Message[] = [];
  return {
    notified,
    notify(message) {
      notified.push(message);
    },
  };
}

export interface TestClock {
  now(): number;
  set(ms: number): void;
  advance(ms: number): void;
}

export interface RenderAppOptions {
  /** One end of a fake link. A fresh link is made when missing. */
  endpoint?: FakeEndpoint;
  /** Database name suffix. Each value is a separate fake-indexeddb database. */
  tabId?: string;
  /** The clock starts here. */
  startTime?: number;
  tickMs?: number;
}

export interface RenderAppResult extends RenderResult {
  endpoint: FakeEndpoint;
  /** The other end of the link, when the helper made it. */
  peer: FakeEndpoint | undefined;
  db: PulseDatabase;
  alerter: RecordingAlerter;
  clock: TestClock;
  services: Services;
  /** The Store the app created. Resolves once the app has built it. */
  getStore(): Store | null;
  /** Restores the real clock and closes the database. */
  cleanup(): void;
}

let tabCounter = 0;

/**
 * Renders App with fake-indexeddb, a fake link endpoint, a recording alerter
 * and a controllable clock.
 */
export async function renderApp(options: RenderAppOptions = {}): Promise<RenderAppResult> {
  let endpoint = options.endpoint;
  let peer: FakeEndpoint | undefined;
  if (!endpoint) {
    const link = createFakeLink({ rng: seededRng(1) });
    endpoint = link.a;
    peer = link.b;
  }

  let time = options.startTime ?? 1_700_000_000_000;
  let idCount = 0;
  const tabId = options.tabId ?? `test-${++tabCounter}`;
  const restoreClock = overrideClock({
    now: () => time,
    newId: () => `${tabId}-id-${++idCount}`,
  });
  const clock: TestClock = {
    now: () => time,
    set(ms) {
      time = ms;
    },
    advance(ms) {
      time += ms;
    },
  };

  const db = await openTabDb(tabId);
  const alerter = createRecordingAlerter();
  const services: Services = {
    transport: endpoint,
    db,
    alerter,
    ...(options.tickMs !== undefined ? { tickMs: options.tickMs } : {}),
  };

  let store: Store | null = null;
  const result = render(
    <App
      services={services}
      onStore={(created) => {
        store = created;
      }}
    />,
  );

  return {
    ...result,
    endpoint,
    peer,
    db,
    alerter,
    clock,
    services,
    getStore: () => store,
    cleanup() {
      result.unmount();
      restoreClock();
      db.close();
    },
  };
}
