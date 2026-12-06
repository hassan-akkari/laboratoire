import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { describeError } from "./error-text";
import { attachPoolErrorLogger } from "./db/pool-errors";

const URL_WITH_PASSWORD = "postgresql://owner:hunter2-secret@ep-x.neon.tech/app?sslmode=require";

describe("describeError", () => {
  it("prints the message and the code when there is one", () => {
    const e = Object.assign(new Error('relation "vendors" does not exist'), { code: "42P01" });
    expect(describeError(e)).toBe('relation "vendors" does not exist (code 42P01)');
  });

  it("prints the message alone without a code", () => {
    expect(describeError(new Error("connect ECONNREFUSED 127.0.0.1:5432"))).toBe(
      "connect ECONNREFUSED 127.0.0.1:5432",
    );
  });

  it("never prints a configured connection string or any postgres URL", () => {
    const e = new Error(`could not use ${URL_WITH_PASSWORD} and postgres://u:p@h/db`);
    const out = describeError(e, [URL_WITH_PASSWORD]);
    expect(out).not.toContain("hunter2");
    expect(out).not.toContain("u:p@");
    expect(out).toContain("[redacted]");
  });

  it("redacts the configured value even when it is not a URL", () => {
    expect(describeError(new Error("bad value s3cr3t-value"), ["s3cr3t-value"])).toBe(
      "bad value [redacted]",
    );
  });

  it("handles non-Error throws", () => {
    expect(describeError("boom")).toBe("unknown error");
    expect(describeError(undefined)).toBe("unknown error");
  });
});

describe("attachPoolErrorLogger", () => {
  it("handles an idle-client error instead of letting it crash the process", () => {
    const pool = new EventEmitter();
    const log = vi.fn();
    attachPoolErrorLogger(pool, log, [URL_WITH_PASSWORD]);
    // An EventEmitter with no 'error' listener throws on emit; with one it does not.
    expect(() =>
      pool.emit("error", new Error(`Connection terminated (${URL_WITH_PASSWORD})`)),
    ).not.toThrow();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain("Connection terminated");
    expect(log.mock.calls[0][0]).not.toContain("hunter2");
  });
});
