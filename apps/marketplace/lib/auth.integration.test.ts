import {
  createAuth,
  createDrizzleThrottleStore,
  type AppAuth,
  type Mailer,
} from "@laboratoire/auth";
import { runWithEndpointContext } from "@better-auth/core/context";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/testDb";
import { makeUser } from "@/tests/helpers/fixtures";
import type { Db } from "./db/client";
import * as schema from "./db/schema";

/**
 * The real `createAuth` on an in-process Postgres with the shipped migrations,
 * driven mostly through `auth.api`. The fake mailer stands in for Resend and
 * captures the codes. Better Auth's IP rate limiter does not apply to `auth.api`
 * calls, so those tests see only the per-email caps; the IP limiter is checked
 * through `auth.handler` (the HTTP entry point the route mounts).
 */

let db: Db;
let close: () => Promise<void>;
let auth: AppAuth;
let sent: { to: string; code: string }[];

const mailer: Mailer = {
  async sendSignInCode(to, code) {
    sent.push({ to, code });
  },
};

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  auth = createAuth({
    db,
    schema,
    baseURL: "http://localhost:3003",
    secret: "test-secret-0123456789-0123456789-abcdef",
    rpID: "localhost",
    rpName: "Marketplace test",
    mailer,
    throttle: createDrizzleThrottleStore(db, schema.authThrottle),
  });
});
afterAll(async () => {
  await close();
});
beforeEach(() => {
  sent = [];
});

function sendCode(email: string) {
  return auth.api.sendVerificationOTP({
    body: { email, type: "sign-in" },
    asResponse: true,
  });
}

/** Requests a code, signs in with it, and returns the session cookie header. */
async function signInWithEmailCode(email: string) {
  const res = await sendCode(email);
  expect(res.status).toBe(200);
  const code = sent.at(-1)?.code;
  if (!code) throw new Error("no code was sent");
  const { headers, response } = await auth.api.signInEmailOTP({
    body: { email, otp: code },
    returnHeaders: true,
  });
  const cookie = (headers.get("set-cookie") ?? "")
    .split(/,(?=\s*[^;,=\s]+=)/)
    .map((c) => c.split(";")[0].trim())
    .join("; ");
  return { cookie: new Headers({ cookie }), userId: response.user.id };
}

/** Before-hook refusals are thrown to `auth.api` callers; over HTTP they become this status. */
async function expectRefused(p: Promise<unknown>, statusCode: number) {
  await expect(p).rejects.toMatchObject({ statusCode });
}

const usersWithEmail = (email: string) =>
  db.select().from(schema.user).where(eq(schema.user.email, email));

describe("email-code sign-in", () => {
  it("signs ' Test@Example.com ' and 'test@example.com' into one account", async () => {
    const first = await signInWithEmailCode(" Test@Example.com ");
    const second = await signInWithEmailCode("test@example.com");

    expect(second.userId).toBe(first.userId);
    expect(await usersWithEmail("test@example.com")).toHaveLength(1);
    expect(sent.map((s) => s.to)).toEqual(["test@example.com", "test@example.com"]);
  });

  it("stamps auth_method = email_otp on the created session", async () => {
    const { userId } = await signInWithEmailCode("stamp@example.com");
    const sessions = await db
      .select({ authMethod: schema.session.authMethod })
      .from(schema.session)
      .where(eq(schema.session.userId, userId));
    expect(sessions).toEqual([{ authMethod: "email_otp" }]);
  });

  it("stores the code hashed, never in plain text", async () => {
    await sendCode("hash@example.com");
    const code = sent.at(-1)!.code;
    expect(code).toMatch(/^\d{8}$/);
    const rows = await db.select().from(schema.verification);
    const row = rows.find((r) => r.identifier.includes("hash@example.com"));
    expect(row).toBeDefined();
    expect(row!.value).not.toContain(code);
  });

  it("blocks the 6th send in 15 minutes with a response identical to an allowed one", async () => {
    const email = "throttle@example.com";
    const responses = [];
    for (let i = 0; i < 6; i++) {
      const res = await sendCode(email);
      responses.push({
        status: res.status,
        contentType: res.headers.get("content-type"),
        body: await res.text(),
      });
    }
    expect(sent).toHaveLength(5);
    expect(responses[5]).toEqual(responses[0]);
    expect(responses[0]).toMatchObject({ status: 200, body: JSON.stringify({ success: true }) });
  });

  it("keeps the last emailed code valid when a send is throttled", async () => {
    const email = "keep-code@example.com";
    for (let i = 0; i < 5; i++) await sendCode(email);
    const fifthCode = sent.at(-1)!.code;
    const verificationRow = async () =>
      (await db.select().from(schema.verification)).find((r) =>
        r.identifier.includes(email),
      );
    const before = await verificationRow();

    const sixth = await sendCode(email);
    expect(sixth.status).toBe(200);
    expect(sent).toHaveLength(5);
    expect(await verificationRow()).toEqual(before);

    const signedIn = await auth.api.signInEmailOTP({ body: { email, otp: fifthCode } });
    expect(signedIn.user.email).toBe(email);
  });

  it("blocks verification after 10 attempts for one email", async () => {
    const email = "verify-cap@example.com";
    await sendCode(email);
    for (let i = 0; i < 10; i++) {
      const res = await auth.api.signInEmailOTP({
        body: { email, otp: "00000000" },
        asResponse: true,
      });
      expect(res.status).not.toBe(429);
    }
    await expectRefused(
      auth.api.signInEmailOTP({ body: { email, otp: "00000000" } }),
      429,
    );
  });
});

describe("IP rate limit (HTTP only, stored in the database)", () => {
  it("allows 3 send-code requests per minute from one IP, then answers 429", async () => {
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const res = await auth.handler(
        new Request("http://localhost:3003/api/auth/email-otp/send-verification-otp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3003",
            "x-forwarded-for": "203.0.113.7",
          },
          body: JSON.stringify({ email: `ip-${i}@example.com`, type: "sign-in" }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(await db.select().from(schema.rateLimit)).not.toHaveLength(0);
  });
});

describe("password-reset code endpoints (password login is disabled)", () => {
  const post = (path: string, body: unknown) =>
    auth.handler(
      new Request(`http://localhost:3003/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3003",
          "x-forwarded-for": "203.0.113.50",
        },
        body: JSON.stringify(body),
      }),
    );

  it.each([
    ["/email-otp/request-password-reset", (email: string) => ({ email })],
    ["/forget-password/email-otp", (email: string) => ({ email })],
    [
      "/email-otp/reset-password",
      (email: string) => ({ email, otp: "00000000", password: "a-new-password-123" }),
    ],
  ])("%s answers 404, sends nothing and stores no code", async (path, body) => {
    // An existing account, so a mounted endpoint would really issue a reset code.
    const { userId } = await signInWithEmailCode(`reset${path.replace(/\W+/g, "-")}@example.com`);
    const [{ email }] = await db
      .select({ email: schema.user.email })
      .from(schema.user)
      .where(eq(schema.user.id, userId));
    sent = [];
    const verificationRows = async () =>
      (await db.select().from(schema.verification)).filter((r) => r.identifier.includes(email));
    const before = await verificationRows();

    const res = await post(path, body(email));

    expect(res.status).toBe(404);
    expect(sent).toHaveLength(0);
    expect(await verificationRows()).toEqual(before);
  });
});

describe("admin passkey rules", () => {
  async function adminOnEmailCodeSession(email: string) {
    const signedIn = await signInWithEmailCode(email);
    await db
      .update(schema.user)
      .set({ role: "admin" })
      .where(eq(schema.user.id, signedIn.userId));
    return signedIn;
  }

  async function addPasskeyRow(userId: string, n: number) {
    const [row] = await db
      .insert(schema.passkey)
      .values({
        userId,
        publicKey: `pk-${userId}-${n}`,
        credentialID: `cred-${userId}-${n}`,
        counter: 0,
        deviceType: "singleDevice",
        backedUp: false,
        createdAt: new Date(),
      })
      .returning();
    return row;
  }

  it("lets an ordinary user start adding a passkey from an email-code session", async () => {
    const { cookie } = await signInWithEmailCode("buyer@example.com");
    const res = await auth.api.generatePasskeyRegistrationOptions({
      headers: cookie,
      asResponse: true,
    });
    expect(res.status).toBe(200);
  });

  it("refuses an admin adding a passkey from an email-code session", async () => {
    const { cookie } = await adminOnEmailCodeSession("admin-add@example.com");
    await expectRefused(
      auth.api.generatePasskeyRegistrationOptions({ headers: cookie }),
      403,
    );
    // Same refusal through the HTTP handler the route mounts.
    const res = await auth.handler(
      new Request("http://localhost:3003/api/auth/passkey/generate-register-options", {
        headers: cookie,
      }),
    );
    expect(res.status).toBe(403);
  });

  it("refuses an admin removing their last passkey, allows removing one of two", async () => {
    const { cookie, userId } = await adminOnEmailCodeSession("admin-remove@example.com");
    const first = await addPasskeyRow(userId, 1);
    await expectRefused(
      auth.api.deletePasskey({ headers: cookie, body: { id: first.id } }),
      403,
    );

    await addPasskeyRow(userId, 2);
    const oneOfTwo = await auth.api.deletePasskey({
      headers: cookie,
      body: { id: first.id },
      asResponse: true,
    });
    expect(oneOfTwo.status).toBe(200);
  });
});

describe("session stamping hook", () => {
  /**
   * Better Auth runs every endpoint inside an endpoint context whose `path` is
   * the endpoint's route (api/dispatch.mjs in 1.7.29). This drives the real
   * session-create hook under the path the passkey sign-in endpoint uses,
   * without a WebAuthn ceremony.
   */
  async function createSessionAs(path: string | null, userId: string) {
    const ctx = await auth.$context;
    const create = () => ctx.internalAdapter.createSession(userId);
    return path ? runWithEndpointContext({ path, context: ctx } as never, create) : create();
  }

  it("stamps passkey for a session created by /passkey/verify-authentication", async () => {
    const u = await makeUser(db);
    const s = await createSessionAs("/passkey/verify-authentication", u.id);
    expect(s).toMatchObject({ userId: u.id, authMethod: "passkey" });
  });

  it("refuses a session created by passkey registration or outside any endpoint", async () => {
    const u = await makeUser(db);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createSessionAs("/passkey/verify-registration", u.id)).toBeNull();
    expect(await createSessionAs(null, u.id)).toBeNull();
    expect(logged.mock.calls.flat().join(" ")).toContain(
      "refused to create a session from /passkey/verify-registration",
    );
    logged.mockRestore();
    const rows = await db
      .select()
      .from(schema.session)
      .where(eq(schema.session.userId, u.id));
    expect(rows).toHaveLength(0);
  });
});
