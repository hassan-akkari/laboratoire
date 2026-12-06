import { describe, expect, it } from "vitest";
import {
  authMethodForPath,
  isPlatformAdmin,
  type AppSession,
  type AuthMethod,
} from "./session";

function session(role: "user" | "admin", authMethod: AuthMethod): AppSession {
  return {
    user: { id: "u1", email: "a@example.com", role },
    session: { id: "s1", authMethod },
  };
}

describe("isPlatformAdmin", () => {
  it("refuses an admin on an email-code session", () => {
    expect(isPlatformAdmin(session("admin", "email_otp"))).toBe(false);
  });
  it("accepts an admin on a passkey session", () => {
    expect(isPlatformAdmin(session("admin", "passkey"))).toBe(true);
  });
  it("refuses a non-admin on a passkey session", () => {
    expect(isPlatformAdmin(session("user", "passkey"))).toBe(false);
  });
  it("refuses no session", () => {
    expect(isPlatformAdmin(null)).toBe(false);
  });
});

describe("authMethodForPath", () => {
  it("stamps email_otp for the email-code sign-in endpoint", () => {
    expect(authMethodForPath("/sign-in/email-otp")).toBe("email_otp");
  });
  it("stamps passkey for the passkey sign-in endpoint", () => {
    expect(authMethodForPath("/passkey/verify-authentication")).toBe("passkey");
  });
  it("returns null for every other path that can create a session", () => {
    for (const path of [
      "/passkey/verify-registration",
      "/email-otp/verify-email",
      "/verify-email",
      "/sign-in/email",
      "/sign-up/email",
      "/change-password",
      undefined,
    ]) {
      expect(authMethodForPath(path)).toBeNull();
    }
  });
});
