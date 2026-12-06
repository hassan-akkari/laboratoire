import { createDrizzleThrottleStore, type ThrottleStore } from "@laboratoire/auth";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "@/tests/helpers/testDb";
import { authThrottle } from "./db/schema";

const WINDOW_SEC = 15 * 60;
const t0 = new Date("2027-01-01T10:00:00Z");
const at = (sec: number) => new Date(t0.getTime() + sec * 1000);

let store: ThrottleStore;
let close: () => Promise<void>;

beforeAll(async () => {
  const testDb = await createTestDb();
  close = testDb.close;
  store = createDrizzleThrottleStore(testDb.db, authThrottle);
});
afterAll(async () => {
  await close();
});

async function callTimes(key: string, n: number, now: Date) {
  const results = [];
  for (let i = 0; i < n; i++) results.push(await store.checkAndCount(key, 5, WINDOW_SEC, now));
  return results;
}

describe("createDrizzleThrottleStore", () => {
  it("allows 5 calls then blocks the 6th within the window, with retryAfterSec > 0", async () => {
    const results = await callTimes("send:a@example.com", 6, t0);
    expect(results.slice(0, 5).every((r) => r.allowed)).toBe(true);
    expect(results[5].allowed).toBe(false);
    expect(results[5].retryAfterSec).toBeGreaterThan(0);
  });

  it("allows again after the window has passed", async () => {
    await callTimes("send:b@example.com", 6, t0);
    const later = await store.checkAndCount("send:b@example.com", 5, WINDOW_SEC, at(WINDOW_SEC));
    expect(later).toEqual({ allowed: true, retryAfterSec: 0 });
  });

  it("counts keys independently", async () => {
    await callTimes("send:c@example.com", 6, t0);
    const other = await store.checkAndCount("send:d@example.com", 5, WINDOW_SEC, t0);
    expect(other.allowed).toBe(true);
  });

  it("counts concurrent calls for one key without losing any", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => store.checkAndCount("send:e@example.com", 5, WINDOW_SEC, t0)),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });
});
