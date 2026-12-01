import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHRASES } from "../copy";

const updateSW = vi.fn(async (_reload?: boolean) => {});
let needRefresh: (() => void) | undefined;

vi.mock("../pwa", () => ({
  registerUpdate: (cb: () => void) => {
    needRefresh = cb;
    return updateSW;
  },
}));

import { UpdatePrompt } from "./UpdatePrompt";

beforeEach(() => {
  updateSW.mockClear();
  needRefresh = undefined;
});
afterEach(cleanup);

describe("UpdatePrompt", () => {
  it("shows nothing at first", () => {
    render(<UpdatePrompt />);
    expect(needRefresh).toBeTypeOf("function");
    expect(screen.queryByText(PHRASES.updateReady)).toBeNull();
    expect(screen.queryByRole("button", { name: "Reload" })).toBeNull();
    expect(updateSW).not.toHaveBeenCalled();
  });

  it("shows the text and Reload after onNeedRefresh, and reloads only on click", () => {
    render(<UpdatePrompt />);
    act(() => needRefresh?.());
    expect(screen.getByText(PHRASES.updateReady)).toBeTruthy();
    expect(updateSW).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(updateSW).toHaveBeenCalledTimes(1);
    expect(updateSW).toHaveBeenCalledWith(true);
  });
});

describe("PWA config", () => {
  const root = process.cwd();
  const config = readFileSync(resolve(root, "vite.config.ts"), "utf8");

  it('uses registerType: "prompt"', () => {
    expect(config).toMatch(/registerType:\s*["']prompt["']/);
  });

  it("lists a manifest icon whose file exists", () => {
    const match = /src:\s*["']([^"']+)["']/.exec(config);
    expect(match).not.toBeNull();
    expect(existsSync(resolve(root, "public", match![1]!))).toBe(true);
  });
});
