import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Message } from "../../domain";
import { openTabDb } from "../tabDb";
import { renderApp } from "../testing";
import type { RenderAppResult } from "../testing";

let app: RenderAppResult | undefined;
let counter = 0;

afterEach(() => {
  app?.cleanup();
  app = undefined;
  window.location.hash = "";
});

async function openCompose(tabId = `compose-${++counter}`): Promise<RenderAppResult> {
  const db = await openTabDb(tabId);
  await db.put("settings", { name: "device", value: "Clinic" });
  await db.put("settings", { name: "online", value: true });
  db.close();
  window.location.hash = "#/compose";
  app = await renderApp({ tabId, startTime: 1_700_000_000_000 });
  await screen.findByRole("navigation", { name: "Main" });
  return app;
}

function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function sendButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Send" });
}

function allMessages(a: RenderAppResult): Message[] {
  const state = a.getStore()?.getSnapshot().state;
  return state ? [...state.outbox, ...state.sent] : [];
}

describe("Compose", () => {
  it("shows the counter as N / 140 using the trimmed length", async () => {
    await openCompose();
    expect(screen.getByText("0 / 140")).toBeTruthy();
    type("Message", "  abc  ");
    expect(screen.getByText("3 / 140")).toBeTruthy();
  });

  it("disables Send and says to write a message when the message is empty", async () => {
    await openCompose();
    type("To", "On-call");
    expect(sendButton().disabled).toBe(true);
    expect(screen.getByText("Write a message first.")).toBeTruthy();
  });

  it("disables Send for a whitespace-only message", async () => {
    await openCompose();
    type("To", "On-call");
    type("Message", "   \n  ");
    expect(sendButton().disabled).toBe(true);
    expect(screen.getByText("Write a message first.")).toBeTruthy();
    expect(screen.getByText("0 / 140")).toBeTruthy();
  });

  it("disables Send for 141 characters and accepts 140", async () => {
    await openCompose();
    type("To", "On-call");
    type("Message", "a".repeat(141));
    expect(sendButton().disabled).toBe(true);
    expect(screen.getByText("Messages can be up to 140 characters.")).toBeTruthy();
    type("Message", "a".repeat(140));
    expect(sendButton().disabled).toBe(false);
    expect(screen.queryByText("Messages can be up to 140 characters.")).toBeNull();
  });

  it("disables Send and says who it is for when To is empty", async () => {
    await openCompose();
    type("Message", "Hello");
    type("To", "   ");
    expect(sendButton().disabled).toBe(true);
    expect(screen.getByText("Write who it is for first.")).toBeTruthy();
    type("To", "On-call");
    expect(sendButton().disabled).toBe(false);
  });

  it("selects exactly one priority, Routine first, and a click moves the selection", async () => {
    await openCompose();
    const checked = () =>
      screen
        .getAllByRole("radio")
        .filter((r) => r.getAttribute("aria-checked") === "true")
        .map((r) => r.getAttribute("aria-label"));
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(checked()).toEqual(["Routine"]);
    fireEvent.click(screen.getByRole("radio", { name: "Emergency" }));
    expect(checked()).toEqual(["Emergency"]);
    fireEvent.click(screen.getByRole("radio", { name: "Urgent" }));
    expect(checked()).toEqual(["Urgent"]);
  });

  it("dispatches SEND_REQUESTED with the trimmed body, priority, and clock id and time", async () => {
    const tabId = `compose-${++counter}`;
    const a = await openCompose(tabId);
    a.clock.set(1_700_000_123_456);
    type("To", " On-call ");
    type("Message", "  Need help  ");
    fireEvent.click(screen.getByRole("radio", { name: "Urgent" }));
    fireEvent.click(sendButton());

    await waitFor(() => {
      expect(allMessages(a)).toHaveLength(1);
    });
    const message = allMessages(a)[0] as Message;
    expect(message.body).toBe("Need help");
    expect(message.priority).toBe("urgent");
    expect(message.to).toBe("On-call");
    expect(message.createdAt).toBe(1_700_000_123_456);
    expect(message.id).toMatch(new RegExp(`^${tabId}-id-\\d+$`));
  });

  it('online send shows "Sent." and goes to #/sent, and clears the fields', async () => {
    const a = await openCompose();
    type("To", "On-call");
    type("Message", "Hello");
    fireEvent.click(sendButton());
    await waitFor(() => {
      expect(window.location.hash).toBe("#/sent");
    });
    expect(a.getStore()?.getSnapshot().notice).toBe("Sent.");
    window.location.hash = "#/compose";
    await waitFor(() => {
      expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("");
    });
    expect((screen.getByLabelText("To") as HTMLInputElement).value).toBe("");
  });

  it('offline send shows the saved text and goes to #/sent', async () => {
    const a = await openCompose();
    act(() => {
      a.getStore()?.setAirplane(true);
    });
    type("To", "On-call");
    type("Message", "Hello");
    fireEvent.click(sendButton());
    await waitFor(() => {
      expect(window.location.hash).toBe("#/sent");
    });
    expect(a.getStore()?.getSnapshot().notice).toBe("Saved. Sent when you are back online.");
    expect(allMessages(a)[0]?.status).toBe("queued");
  });
});
