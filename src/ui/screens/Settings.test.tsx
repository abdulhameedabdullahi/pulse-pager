import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Event } from "../../sync";
import { overrideClock } from "../clock";
import { openTabDb } from "../tabDb";
import { renderApp } from "../testing";
import type { RenderAppResult } from "../testing";
import { SIMULATION_NOTE } from "./Settings";

const dispatched: Event[] = [];

// Wrap the real runner so the test can see which events the screen causes.
vi.mock("../../transport/runner", async () => {
  const actual =
    await vi.importActual<typeof import("../../transport/runner")>("../../transport/runner");
  return {
    ...actual,
    createRunner: (...args: Parameters<typeof actual.createRunner>) => {
      const runner = actual.createRunner(...args);
      return {
        ...runner,
        dispatch(event: Event) {
          dispatched.push(event);
          runner.dispatch(event);
        },
      };
    },
  };
});

let app: RenderAppResult | undefined;
let counter = 0;

beforeEach(() => {
  dispatched.length = 0;
});

afterEach(() => {
  app?.cleanup();
  app = undefined;
  window.location.hash = "";
});

async function openSettings(
  online: boolean,
  tabId?: string,
  relay?: { initialRoom?: string },
): Promise<RenderAppResult> {
  const id = tabId ?? `settings-${++counter}`;
  if (tabId === undefined) {
    const db = await openTabDb(id);
    await db.put("settings", { name: "device", value: "Clinic" });
    await db.put("settings", { name: "online", value: online });
    db.close();
  }
  window.location.hash = "#/settings";
  app = await renderApp({ tabId: id, ...(relay ? { relay } : {}) });
  await screen.findByRole("switch", { name: /Airplane mode/ });
  return app;
}

function strip(): string {
  return screen.getByRole("status").textContent ?? "";
}

describe("Settings", () => {
  it("turning Airplane mode on dispatches WENT_OFFLINE, calls setOnline(false) and shows OFFLINE", async () => {
    const a = await openSettings(true);
    const spy = vi.spyOn(a.endpoint, "setOnline");
    expect(strip()).toContain("ONLINE");
    dispatched.length = 0;

    fireEvent.click(screen.getByRole("switch", { name: /Airplane mode/ }));

    await waitFor(() => {
      expect(strip()).toContain("OFFLINE");
    });
    expect(dispatched).toContainEqual({ type: "WENT_OFFLINE" });
    expect(spy).toHaveBeenCalledWith(false);
    expect(screen.getByRole("switch", { name: /Airplane mode/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("turning Airplane mode off dispatches WENT_ONLINE, calls setOnline(true) and shows ONLINE", async () => {
    const a = await openSettings(false);
    const spy = vi.spyOn(a.endpoint, "setOnline");
    expect(strip()).toContain("OFFLINE");
    dispatched.length = 0;

    fireEvent.click(screen.getByRole("switch", { name: /Airplane mode/ }));

    await waitFor(() => {
      expect(strip()).toContain("ONLINE");
    });
    expect(strip()).not.toContain("OFFLINE");
    expect(dispatched.some((e) => e.type === "WENT_ONLINE")).toBe(true);
    expect(spy).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch", { name: /Airplane mode/ }).getAttribute("aria-checked")).toBe("false");
  });

  it("restores the switch and the strip from the saved setting after a reload", async () => {
    const tabId = `settings-reload-${++counter}`;
    const db = await openTabDb(tabId);
    await db.put("settings", { name: "device", value: "Clinic" });
    await db.put("settings", { name: "online", value: true });
    db.close();

    await openSettings(true, tabId);
    fireEvent.click(screen.getByRole("switch", { name: /Airplane mode/ }));
    await waitFor(() => {
      expect(strip()).toContain("OFFLINE");
    });
    // Give the save time to finish before the tab closes.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    app?.cleanup();
    app = undefined;

    await openSettings(true, tabId);
    expect(screen.getByRole("switch", { name: /Airplane mode/ }).getAttribute("aria-checked")).toBe("true");
    expect(strip()).toContain("OFFLINE");
  });

  it("gives the switch the switch role and a name", async () => {
    await openSettings(true);
    const sw = screen.getByRole("switch", { name: /^Airplane mode/ });
    expect(sw.getAttribute("role")).toBe("switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
  });

  it("shows the simulation note", async () => {
    await openSettings(true);
    expect(screen.getByText(SIMULATION_NOTE)).toBeTruthy();
  });
});

const WARNING =
  "Alerts pass through a shared relay and stay there for up to 24 hours. Do not send private information.";
const INVALID = "Room codes are 6 to 32 letters, numbers or dashes.";

function roomStatus(): string {
  const el = document.querySelector(".settings__room [role='status']");
  return el?.textContent ?? "";
}

function roomField(): HTMLInputElement {
  return screen.getByLabelText("Room code") as HTMLInputElement;
}

describe("Settings room code", () => {
  it("has no room field when relay is missing, and still shows the warning", async () => {
    await openSettings(true);
    expect(screen.queryByLabelText("Room code")).toBeNull();
    expect(screen.queryByRole("button", { name: "Generate" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByText(WARNING)).toBeTruthy();
  });

  it("Generate fills the field with 8 characters from a-z0-9", async () => {
    await openSettings(true, undefined, {});
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(roomField().value).toMatch(/^[a-z0-9]{8}$/);
  });

  it("Generate uses the room code from the clock", async () => {
    await openSettings(true, undefined, {});
    const restore = overrideClock({ roomCode: () => "abcd1234" });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));
      expect(roomField().value).toBe("abcd1234");
    } finally {
      restore();
    }
  });

  it("Save with a valid code shows the message and switches", async () => {
    const a = await openSettings(true, undefined, {});
    expect(screen.getByText(SIMULATION_NOTE)).toBeTruthy();
    fireEvent.change(roomField(), { target: { value: "  Clinic-01 " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(roomStatus()).toBe("Saved. Pulse now sends through room clinic-01.");
    });
    expect(a.switches).toEqual(["clinic-01"]);
    expect(screen.queryByText(SIMULATION_NOTE)).toBeNull();
    expect(screen.getByText("Alerts go through the relay when you have a connection.")).toBeTruthy();
    expect(screen.getByText(WARNING)).toBeTruthy();
  });

  it("Save with an invalid code shows the message and does not switch", async () => {
    const a = await openSettings(true, undefined, {});
    fireEvent.change(roomField(), { target: { value: "ab" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(roomStatus()).toBe(INVALID);
    });
    expect(a.switches).toEqual([]);
    expect(screen.getByText(SIMULATION_NOTE)).toBeTruthy();
  });

  it("Save with an empty field returns to the demo link", async () => {
    const a = await openSettings(true, undefined, { initialRoom: "clinic-01" });
    expect(roomField().value).toBe("clinic-01");
    expect(screen.queryByText(SIMULATION_NOTE)).toBeNull();
    fireEvent.change(roomField(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(roomStatus()).toBe("Saved. Pulse now uses the demo link between tabs.");
    });
    expect(a.switches).toEqual([""]);
    expect(screen.getByText(SIMULATION_NOTE)).toBeTruthy();
    expect(screen.getByText(WARNING)).toBeTruthy();
  });
});

const DEMO_NOTE = "Demo mode: alerts escalate after 10 seconds.";

describe("Settings fast escalation switch", () => {
  it("switch is off by default and demo note is hidden", async () => {
    await openSettings(true);
    const sw = screen.getByRole("switch", { name: /Fast escalation/ });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(DEMO_NOTE)).toBeNull();
  });

  it("switch on shows the demo note, switch off hides it", async () => {
    await openSettings(true);
    fireEvent.click(screen.getByRole("switch", { name: /Fast escalation/ }));
    await waitFor(() => {
      expect(screen.getByText(DEMO_NOTE)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("switch", { name: /Fast escalation/ }));
    await waitFor(() => {
      expect(screen.queryByText(DEMO_NOTE)).toBeNull();
    });
  });

  it("setting persists after a reload", async () => {
    const tabId = `settings-fast-reload-${++counter}`;
    const db = await openTabDb(tabId);
    await db.put("settings", { name: "device", value: "Clinic" });
    await db.put("settings", { name: "online", value: true });
    db.close();

    await openSettings(true, tabId);
    fireEvent.click(screen.getByRole("switch", { name: /Fast escalation/ }));
    await waitFor(() => { expect(screen.getByText(DEMO_NOTE)).toBeTruthy(); });
    // Allow the async save to complete before closing.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
    app?.cleanup();
    app = undefined;

    await openSettings(true, tabId);
    expect(screen.getByRole("switch", { name: /Fast escalation/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(DEMO_NOTE)).toBeTruthy();
  });
});
