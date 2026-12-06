import { describe, expect, it } from "vitest";
import { throttleDecision } from "./throttle";

const WINDOW_SEC = 15 * 60;
const t0 = new Date("2027-01-01T10:00:00Z");
const at = (sec: number) => new Date(t0.getTime() + sec * 1000);

/** Runs `n` consecutive decisions at time `now`, feeding each `next` into the following call. */
function run(n: number, limit: number, now: Date) {
  let row: { count: number; windowStart: Date } | null = null;
  const results = [];
  for (let i = 0; i < n; i++) {
    const r = throttleDecision(row, limit, WINDOW_SEC, now);
    results.push(r);
    row = r.next;
  }
  return { results, row };
}

describe("throttleDecision", () => {
  it("starts a window on the first call", () => {
    const r = throttleDecision(null, 5, WINDOW_SEC, t0);
    expect(r).toEqual({
      allowed: true,
      retryAfterSec: 0,
      next: { count: 1, windowStart: t0 },
    });
  });

  it("allows the 5th call and blocks the 6th within the window", () => {
    const { results } = run(6, 5, t0);
    expect(results.slice(0, 5).every((r) => r.allowed)).toBe(true);
    expect(results[5].allowed).toBe(false);
    expect(results[5].retryAfterSec).toBe(WINDOW_SEC);
  });

  it("does not count a blocked call", () => {
    const { results } = run(7, 5, t0);
    expect(results[6].next).toEqual({ count: 5, windowStart: t0 });
  });

  it("reports the seconds left until the window ends", () => {
    const row = { count: 5, windowStart: t0 };
    expect(throttleDecision(row, 5, WINDOW_SEC, at(WINDOW_SEC - 1))).toMatchObject({
      allowed: false,
      retryAfterSec: 1,
    });
  });

  it("starts a new window once the old one has passed", () => {
    const row = { count: 5, windowStart: t0 };
    const r = throttleDecision(row, 5, WINDOW_SEC, at(WINDOW_SEC));
    expect(r).toEqual({
      allowed: true,
      retryAfterSec: 0,
      next: { count: 1, windowStart: at(WINDOW_SEC) },
    });
  });
});
