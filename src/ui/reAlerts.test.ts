import { describe, expect, it } from "vitest";
import type { HistoryEntry, Message, Priority, Status } from "../domain";
import { evaluateReAlerts } from "./reAlerts";

const T = 10_000;
const D = 1_000;

function make(
  id: string,
  priority: Priority = "emergency",
  status: Status = "delivered",
): Message {
  const history: HistoryEntry[] = [
    { status: "queued", at: 0 },
    { status: "delivered", at: D },
  ];
  if (status === "acknowledged") history.push({ status: "acknowledged", at: D + 1 });
  return {
    id,
    from: "Ana",
    to: "Ben",
    body: "Help",
    priority,
    createdAt: 0,
    status,
    history,
  };
}

describe("evaluateReAlerts", () => {
  it("does not fire before the first slot", () => {
    const shown = new Map<string, number>();
    const out = evaluateReAlerts([make("a")], D + T - 1, T, shown);
    expect(out).toEqual([]);
    expect(shown.get("a") ?? 0).toBe(0);
  });

  it("fires once at the first slot and not again until the next", () => {
    const shown = new Map<string, number>();
    const m = make("a");
    expect(evaluateReAlerts([m], D + T, T, shown)).toEqual([m]);
    expect(shown.get("a")).toBe(1);
    expect(evaluateReAlerts([m], D + T, T, shown)).toEqual([]);
    expect(evaluateReAlerts([m], D + 2 * T - 1, T, shown)).toEqual([]);
    expect(evaluateReAlerts([m], D + 2 * T, T, shown)).toEqual([m]);
  });

  it("fires once after a long gap, then waits for the next future slot", () => {
    const shown = new Map<string, number>();
    const m = make("a");
    const now = D + 4 * T + 5;
    expect(evaluateReAlerts([m], now, T, shown)).toEqual([m]);
    expect(evaluateReAlerts([m], now, T, shown)).toEqual([]);
    expect(evaluateReAlerts([m], D + 5 * T - 1, T, shown)).toEqual([]);
    expect(evaluateReAlerts([m], D + 5 * T, T, shown)).toEqual([m]);
  });

  it("stops after 5 re-alerts", () => {
    const shown = new Map<string, number>();
    const m = make("a");
    let fired = 0;
    for (let k = 1; k <= 20; k++) {
      fired += evaluateReAlerts([m], D + k * T, T, shown).length;
    }
    expect(fired).toBe(5);
    expect(evaluateReAlerts([m], D + 1000 * T, T, shown)).toEqual([]);
  });

  it("fires nothing after acknowledgement", () => {
    const shown = new Map<string, number>();
    const m = make("a", "emergency", "acknowledged");
    expect(evaluateReAlerts([m], D + 10 * T, T, shown)).toEqual([]);
    expect(shown.size).toBe(0);
  });

  it("ignores routine and urgent messages", () => {
    const shown = new Map<string, number>();
    const inbox = [make("r", "routine"), make("u", "urgent")];
    expect(evaluateReAlerts(inbox, D + 10 * T, T, shown)).toEqual([]);
    expect(shown.size).toBe(0);
  });
});
