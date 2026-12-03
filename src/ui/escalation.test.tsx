// @vitest-environment jsdom
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ESCALATION_MS, MAX_RE_ALERTS } from "../domain/escalation";
import { CLOCK_TICK_MS } from "./escalation";
import { overrideClock } from "./clock";
import { EscalationProvider, useEscalation } from "./escalation";
import type { EscalationValue } from "./escalation";
import { PHRASES } from "./copy";
import type { Store } from "./store";
import { StoreContext } from "./useStore";
import { openTabDb } from "./tabDb";
import { renderApp } from "./testing";
import type { RenderAppResult } from "./testing";

const SNAPSHOT = { phase: "ready", state: null, banner: null, notice: null };
const FAKE_STORE = {
  subscribe: () => () => {},
  getSnapshot: () => SNAPSHOT,
} as unknown as Store;

let seen: EscalationValue;
function Probe() {
  seen = useEscalation();
  return null;
}

function mount() {
  // db and alerter are unused by this task.
  const props = { db: {} as never, alerter: { notify() {} } };
  return render(
    <StoreContext.Provider value={FAKE_STORE}>
      <EscalationProvider {...props}>
        <Probe />
      </EscalationProvider>
    </StoreContext.Provider>,
  );
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("EscalationProvider clock", () => {
  let t = 1000;
  let restore: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    t = 1000;
    restore = overrideClock({ now: () => t });
    setVisibility("visible");
  });
  afterEach(() => {
    restore();
    vi.useRealTimers();
  });

  it("starts with the clock time and the normal timeout", () => {
    mount();
    expect(seen.now).toBe(1000);
    expect(seen.timeoutMs).toBe(ESCALATION_MS);
    expect(seen.fast).toBe(false);
  });

  it("re-reads the clock every 5 seconds while visible", () => {
    mount();
    t = 6000;
    act(() => void vi.advanceTimersByTime(5000));
    expect(seen.now).toBe(6000);
  });

  it("stops while hidden and reads at once when visible again", () => {
    mount();
    act(() => setVisibility("hidden"));
    t = 50_000;
    act(() => void vi.advanceTimersByTime(20_000));
    expect(seen.now).toBe(1000);
    act(() => setVisibility("visible"));
    expect(seen.now).toBe(50_000);
  });
});

// ===========================================================
// Integration tests for label, re-alert and sent screen
// ===========================================================

const BASE_TIME = 1_700_000_000_000;
let escCounter = 0;

/** Seeds a device name so the app skips first run. */
async function seedDevice(tabId: string, name: string): Promise<void> {
  const db = await openTabDb(tabId);
  await db.put("settings", { name: "device", value: name });
  await db.put("settings", { name: "online", value: false });
  db.close();
}

/** Seeds a delivered message directly into a tab's database. */
async function seedDelivered(
  tabId: string,
  id: string,
  area: "inbox" | "sent",
  priority: "emergency" | "urgent" | "routine",
  deliveredAt: number,
  seq = 0,
): Promise<void> {
  const db = await openTabDb(tabId);
  await db.put("messages", {
    id,
    from: area === "inbox" ? "Clinic" : "On-call",
    to: area === "inbox" ? "On-call" : "Clinic",
    body: "Alert body",
    priority,
    status: "delivered",
    createdAt: deliveredAt - 200,
    history: [
      { status: "queued", at: deliveredAt - 300 },
      { status: "delivered", at: deliveredAt },
    ],
    area,
    seq,
  } as never);
  db.close();
}

/** Waits for the app shell nav to appear after boot. */
async function waitForNav(a: RenderAppResult): Promise<void> {
  for (let i = 0; i < 100 && !a.container.querySelector("nav"); i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  }
}

describe("escalation - inbox label", () => {
  let app: RenderAppResult | undefined;

  afterEach(() => {
    vi.useRealTimers();
    app?.cleanup();
    app = undefined;
    window.location.hash = "";
  });

  it("absent one ms before timeout, present at boundary", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-label-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-lbl-1", "inbox", "emergency", BASE_TIME);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    app.clock.set(BASE_TIME + ESCALATION_MS - 1);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.querySelector(".not-ack")).toBeNull();

    app.clock.set(BASE_TIME + ESCALATION_MS);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.querySelector(".not-ack")).toBeTruthy();
    expect(app.container.textContent).toContain(PHRASES.notAcknowledged);
  });

  it("non-emergency never shows NOT ACKNOWLEDGED even when well past timeout", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-label-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-lbl-2", "inbox", "urgent", BASE_TIME);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    app.clock.set(BASE_TIME + ESCALATION_MS * 10);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.querySelector(".not-ack")).toBeNull();
  });

  it("label disappears after the message is acknowledged", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-label-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-lbl-3", "inbox", "emergency", BASE_TIME);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    app.clock.set(BASE_TIME + ESCALATION_MS);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.querySelector(".not-ack")).toBeTruthy();

    act(() => { app!.getStore()!.acknowledge("msg-lbl-3"); });
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.querySelector(".not-ack")).toBeNull();
  });

  it("overdue row appears before the non-overdue row in the same priority group", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-label-${++escCounter}`;
    // A: delivered at BASE_TIME → overdue when now = BASE_TIME + ESCALATION_MS
    // B: delivered at BASE_TIME + ESCALATION_MS → NOT overdue at that moment
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-lbl-4a", "inbox", "emergency", BASE_TIME, 0);
    await seedDelivered(tabId, "msg-lbl-4b", "inbox", "emergency", BASE_TIME + ESCALATION_MS, 1);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME + ESCALATION_MS });
    await waitForNav(app);

    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    const rows = Array.from(app.container.querySelectorAll("[data-message-id]"));
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0]!.getAttribute("data-message-id")).toBe("msg-lbl-4a");
    expect(rows[1]!.getAttribute("data-message-id")).toBe("msg-lbl-4b");
  });
});

describe("escalation - re-alert banner", () => {
  let app: RenderAppResult | undefined;

  afterEach(() => {
    vi.useRealTimers();
    app?.cleanup();
    app = undefined;
    window.location.hash = "";
  });

  it("fires at the first slot and calls alerter.notify", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-ralert-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-ra-1", "inbox", "emergency", BASE_TIME);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);
    expect(app.alerter.notified.length).toBe(0);

    app.clock.set(BASE_TIME + ESCALATION_MS);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.alerter.notified.length).toBe(1);
    expect(app.container.textContent).toContain(PHRASES.stillWaiting("Clinic"));
  });

  it("Open button dismisses the banner and banner returns at the next slot", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-ralert-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-ra-2", "inbox", "emergency", BASE_TIME);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    app.clock.set(BASE_TIME + ESCALATION_MS);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    const reminder = app.container.querySelector(".emergency-banner--reminder");
    expect(reminder).toBeTruthy();

    act(() => { fireEvent.click(reminder!.querySelector("button")!); });
    expect(app.container.querySelector(".emergency-banner--reminder")).toBeNull();

    // Returns at next slot
    app.clock.set(BASE_TIME + ESCALATION_MS * 2);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.querySelector(".emergency-banner--reminder")).toBeTruthy();
  });

  it("fires no more than MAX_RE_ALERTS times", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-ralert-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-ra-3", "inbox", "emergency", BASE_TIME);
    window.location.hash = "#/inbox";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    for (let i = 1; i <= MAX_RE_ALERTS; i++) {
      app.clock.set(BASE_TIME + ESCALATION_MS * i);
      act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    }
    expect(app.alerter.notified.length).toBe(MAX_RE_ALERTS);

    // Past the last slot — no sixth alert
    app.clock.set(BASE_TIME + ESCALATION_MS * (MAX_RE_ALERTS + 1));
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.alerter.notified.length).toBe(MAX_RE_ALERTS);
  });
});

describe("escalation - sent screen", () => {
  let app: RenderAppResult | undefined;

  afterEach(() => {
    vi.useRealTimers();
    app?.cleanup();
    app = undefined;
    window.location.hash = "";
  });

  it("shows Delivered initially and No answer yet once overdue", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-sent-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-sent-1", "sent", "emergency", BASE_TIME);
    window.location.hash = "#/sent";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    expect(app.container.textContent).toContain("Delivered");
    expect(app.container.textContent).not.toContain(PHRASES.noAnswer);

    app.clock.set(BASE_TIME + ESCALATION_MS);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.textContent).toContain(PHRASES.noAnswer);
  });

  it("routine sent message never shows No answer yet", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tabId = `esc-sent-${++escCounter}`;
    await seedDevice(tabId, "On-call");
    await seedDelivered(tabId, "msg-sent-2", "sent", "routine", BASE_TIME);
    window.location.hash = "#/sent";
    app = await renderApp({ tabId, startTime: BASE_TIME });
    await waitForNav(app);

    app.clock.set(BASE_TIME + ESCALATION_MS * 10);
    act(() => void vi.advanceTimersByTime(CLOCK_TICK_MS));
    expect(app.container.textContent).not.toContain(PHRASES.noAnswer);
    expect(app.container.textContent).toContain("Delivered");
  });
});
