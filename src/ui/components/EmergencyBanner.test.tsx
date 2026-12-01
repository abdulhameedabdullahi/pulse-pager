import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Message } from "../../domain";
import type { PulseDatabase } from "../../storage/db";
import { createFakeLink, seededRng } from "../../test-utils/fakeTransport";
import type { FakeEndpoint } from "../../test-utils/fakeTransport";
import { App } from "../App";
import { createAlerter } from "../sound";
import { openTabDb } from "../tabDb";

interface Opened {
  peer: FakeEndpoint;
  endpoint: FakeEndpoint;
  beep: ReturnType<typeof vi.fn>;
  unmount(): void;
}

let opened: Opened | undefined;
let db: PulseDatabase | undefined;
let counter = 0;

const originalVibrate = Object.getOwnPropertyDescriptor(navigator, "vibrate");

function setVibrate(value: unknown): void {
  Object.defineProperty(navigator, "vibrate", { value, configurable: true, writable: true });
}

beforeEach(() => {
  sessionStorage.clear();
  setVibrate(undefined);
});

afterEach(() => {
  opened?.unmount();
  opened = undefined;
  db?.close();
  db = undefined;
  sessionStorage.clear();
  window.location.hash = "";
  if (originalVibrate) Object.defineProperty(navigator, "vibrate", originalVibrate);
  else delete (navigator as unknown as { vibrate?: unknown }).vibrate;
});

function emergency(id: string, from = "Ward"): Message {
  return {
    id,
    from,
    to: "Clinic",
    body: "Come now",
    priority: "emergency",
    createdAt: 1,
    status: "sent",
    history: [
      { status: "queued", at: 1 },
      { status: "sent", at: 2 },
    ],
  };
}

async function openApp(seedInbox: Message[] = []): Promise<Opened> {
  const tabId = `banner-${++counter}`;
  const seed = await openTabDb(tabId);
  await seed.put("settings", { name: "device", value: "Clinic" });
  await seed.put("settings", { name: "online", value: true });
  for (const [seq, m] of seedInbox.entries()) {
    await seed.put("messages", { ...m, status: "delivered", area: "inbox", seq });
  }
  seed.close();

  db = await openTabDb(tabId);
  const link = createFakeLink({ rng: seededRng(1) });
  const beep = vi.fn();
  const alerter = createAlerter({ beep });
  window.location.hash = "#/inbox";
  const result = render(<App services={{ transport: link.a, db, alerter }} />);
  await screen.findByRole("navigation", { name: "Main" });
  link.b.setOnline(true);
  const o: Opened = { peer: link.b, endpoint: link.a, beep, unmount: result.unmount };
  opened = o;
  return o;
}

function arrive(o: Opened, message: Message): void {
  o.peer.send({ kind: "MESSAGE", message });
  act(() => {
    o.endpoint.deliver();
  });
}

describe("EmergencyBanner", () => {
  // This test must run first: the interaction flag is kept for the whole file.
  it("does not beep before the user has interacted, but still vibrates", async () => {
    const vibrate = vi.fn();
    setVibrate(vibrate);
    const o = await openApp();
    arrive(o, emergency("e0"));
    await screen.findByText("EMERGENCY from Ward");
    expect(o.beep).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("shows the banner text, an Open button and an alert role for a new emergency", async () => {
    const o = await openApp();
    expect(screen.queryByRole("alert")).toBeNull();
    arrive(o, emergency("e1", "Ward"));
    const banner = await screen.findByRole("alert");
    expect(banner.textContent).toContain("EMERGENCY from Ward");
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
  });

  it("Open goes to the message and hides the banner", async () => {
    const o = await openApp();
    arrive(o, emergency("e2"));
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(window.location.hash).toBe("#/message/e2");
    await waitFor(() => {
      expect(screen.queryByText("EMERGENCY from Ward")).toBeNull();
    });
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
  });

  it("shows no banner, beep or vibration for emergencies already in the inbox at start", async () => {
    const vibrate = vi.fn();
    setVibrate(vibrate);
    fireEvent.keyDown(window);
    const o = await openApp([emergency("old")]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(screen.queryByText(/EMERGENCY from/)).toBeNull();
    expect(o.beep).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("beeps once after interaction with Sound on, and vibrates when it can", async () => {
    const vibrate = vi.fn();
    setVibrate(vibrate);
    const o = await openApp();
    fireEvent.keyDown(window);
    arrive(o, emergency("e3"));
    await screen.findByText("EMERGENCY from Ward");
    expect(o.beep).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("works when navigator.vibrate does not exist", async () => {
    const o = await openApp();
    fireEvent.keyDown(window);
    expect("vibrate" in navigator && typeof navigator.vibrate === "function").toBe(false);
    arrive(o, emergency("e4"));
    await screen.findByText("EMERGENCY from Ward");
    expect(o.beep).toHaveBeenCalledTimes(1);
  });

  it("does not beep when Sound is off", async () => {
    const o = await openApp();
    fireEvent.keyDown(window);
    act(() => {
      window.location.hash = "#/settings";
    });
    const sound = await screen.findByRole("switch", { name: /Sound/ });
    fireEvent.click(sound);
    expect(screen.getByRole("switch", { name: /Sound/ }).getAttribute("aria-checked")).toBe("false");
    arrive(o, emergency("e5"));
    await screen.findByText("EMERGENCY from Ward");
    expect(o.beep).not.toHaveBeenCalled();
  });
});

describe("Sound switch", () => {
  it("is on by default and the switch changes the saved preference", async () => {
    await openApp();
    act(() => {
      window.location.hash = "#/settings";
    });
    const sound = await screen.findByRole("switch", { name: /Sound/ });
    expect(sound.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sound);
    expect(screen.getByRole("switch", { name: /Sound/ }).getAttribute("aria-checked")).toBe("false");
    expect(sessionStorage.getItem("pulse.sound")).toBe("off");
    fireEvent.click(screen.getByRole("switch", { name: /Sound/ }));
    expect(screen.getByRole("switch", { name: /Sound/ }).getAttribute("aria-checked")).toBe("true");
    expect(sessionStorage.getItem("pulse.sound")).toBe("on");
  });
});
