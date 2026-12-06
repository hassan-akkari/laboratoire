import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resendCalls = vi.hoisted(() => ({
  apiKeys: [] as string[],
  sends: [] as unknown[],
  error: null as null | { name: string; message: string },
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (payload: unknown) => {
        resendCalls.sends.push(payload);
        return { data: resendCalls.error ? null : { id: "e1" }, error: resendCalls.error };
      },
    };
    constructor(apiKey: string) {
      resendCalls.apiKeys.push(apiKey);
    }
  },
}));

const { createConsoleMailer, createResendMailer } = await import("./mailer");

const CODE = "12345678";
let logs: unknown[][];

beforeEach(() => {
  logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args);
    });
  }
  resendCalls.apiKeys.length = 0;
  resendCalls.sends.length = 0;
  resendCalls.error = null;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const loggedText = () => logs.flat().map(String).join("\n");

describe("createConsoleMailer", () => {
  it("logs the code in development and sends nothing", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await createConsoleMailer().sendSignInCode("anna@example.com", CODE);
    expect(loggedText()).toContain(CODE);
    expect(resendCalls.sends).toHaveLength(0);
  });

  it("throws in production without logging the code", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(
      createConsoleMailer().sendSignInCode("anna@example.com", CODE),
    ).rejects.toThrow(/RESEND_API_KEY/);
    expect(loggedText()).not.toContain(CODE);
  });
});

describe("createResendMailer", () => {
  const options = { apiKey: "re_test_key", from: "Shop <no-reply@example.com>", appName: "Shop" };

  it("is constructed with the given key and sends the code to the recipient", async () => {
    await createResendMailer(options).sendSignInCode("anna@example.com", CODE);
    expect(resendCalls.apiKeys).toEqual(["re_test_key"]);
    expect(resendCalls.sends).toHaveLength(1);
    expect(resendCalls.sends[0]).toMatchObject({
      from: options.from,
      to: "anna@example.com",
    });
    expect(JSON.stringify(resendCalls.sends[0])).toContain(CODE);
  });

  it("never logs the code", async () => {
    await createResendMailer(options).sendSignInCode("anna@example.com", CODE);
    expect(loggedText()).not.toContain(CODE);
  });

  it("throws when Resend reports an error, without the code in the message", async () => {
    resendCalls.error = { name: "validation_error", message: "bad from" };
    const send = createResendMailer(options).sendSignInCode("anna@example.com", CODE);
    await expect(send).rejects.toThrow(/validation_error/);
    await send.catch((e: Error) => expect(e.message).not.toContain(CODE));
    expect(loggedText()).not.toContain(CODE);
  });
});
