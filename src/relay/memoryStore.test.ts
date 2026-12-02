import { describe, expect, it } from "vitest";
import type { Envelope } from "../sync/types";
import { createMemoryBackend } from "./memoryStore";
import { MAILBOX_TTL_MS, MAX_PER_MAILBOX } from "./store";

const ROOM = "room-one";
const DEVICE = "bea";
const T0 = 10 * 60_000; // start of a minute

const hello = (n: number): Envelope => ({ kind: "HELLO", device: `d${n}` });

describe("memory store", () => {
  it("starts Seq at 1 and counts up", async () => {
    const { store } = createMemoryBackend();
    expect(await store.append(ROOM, DEVICE, hello(1), T0)).toBe(1);
    expect(await store.append(ROOM, DEVICE, hello(2), T0)).toBe(2);
  });

  it("drops the oldest envelope on the 201st append", async () => {
    const { store } = createMemoryBackend();
    for (let i = 1; i <= MAX_PER_MAILBOX; i++) await store.append(ROOM, DEVICE, hello(i), T0);
    expect(await store.readSince(ROOM, DEVICE, 0, T0)).toHaveLength(MAX_PER_MAILBOX);
    await store.append(ROOM, DEVICE, hello(201), T0);
    const all = await store.readSince(ROOM, DEVICE, 0, T0);
    expect(all).toHaveLength(MAX_PER_MAILBOX);
    expect(all[0]?.seq).toBe(2);
    expect(all[all.length - 1]?.seq).toBe(201);
  });

  it("expires a mailbox at exactly 24 hours, not before", async () => {
    const { store } = createMemoryBackend();
    await store.append(ROOM, DEVICE, hello(1), T0);
    expect(await store.readSince(ROOM, DEVICE, 0, T0 + MAILBOX_TTL_MS - 1)).toHaveLength(1);
    expect(await store.readSince(ROOM, DEVICE, 0, T0 + MAILBOX_TTL_MS)).toHaveLength(0);
  });

  it("does not extend expiry on a poll", async () => {
    const { store } = createMemoryBackend();
    await store.append(ROOM, DEVICE, hello(1), T0);
    await store.readSince(ROOM, DEVICE, 0, T0 + MAILBOX_TTL_MS - 1);
    expect(await store.readSince(ROOM, DEVICE, 0, T0 + MAILBOX_TTL_MS)).toHaveLength(0);
  });

  it("keeps counting after the mailbox expires", async () => {
    const { store } = createMemoryBackend();
    await store.append(ROOM, DEVICE, hello(1), T0);
    await store.append(ROOM, DEVICE, hello(2), T0);
    const later = T0 + MAILBOX_TTL_MS;
    expect(await store.readSince(ROOM, DEVICE, 0, later)).toHaveLength(0);
    expect(await store.append(ROOM, DEVICE, hello(3), later)).toBe(3);
    const all = await store.readSince(ROOM, DEVICE, 0, later);
    expect(all.map((e) => e.seq)).toEqual([3]);
  });
});

describe("memory rate limiter", () => {
  it("allows the 60th hit, refuses the 61st, and allows the first of the next minute", async () => {
    const { limiter } = createMemoryBackend();
    for (let i = 1; i <= 60; i++) {
      expect((await limiter.hit(ROOM, T0 + 1000, 60)).allowed).toBe(true);
    }
    const refused = await limiter.hit(ROOM, T0 + 1000, 60);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSec).toBe(59);
    expect((await limiter.hit(ROOM, T0 + 60_000, 60)).allowed).toBe(true);
  });

  it("counts two rooms separately", async () => {
    const { limiter } = createMemoryBackend();
    for (let i = 1; i <= 61; i++) await limiter.hit("room-one", T0, 60);
    expect((await limiter.hit("room-one", T0, 60)).allowed).toBe(false);
    expect((await limiter.hit("room-two", T0, 60)).allowed).toBe(true);
  });
});
