export type AuthMethod = "email_otp" | "passkey";

export type AppSession = {
  user: { id: string; email: string; role: "user" | "admin" };
  session: { id: string; authMethod: AuthMethod };
};

/**
 * Platform admin = role admin AND a session created by a passkey sign-in.
 * Owning a passkey is not enough: a stolen mailbox can get an email code.
 */
export function isPlatformAdmin(s: AppSession | null): boolean {
  return s?.user.role === "admin" && s.session.authMethod === "passkey";
}

/**
 * The sign-in endpoints allowed to create a session, and the method each one
 * stamps on it. Every other endpoint that would create a session is refused,
 * so a session row can never exist without a known method.
 */
const SESSION_CREATING_PATHS: Readonly<Record<string, AuthMethod>> = {
  "/sign-in/email-otp": "email_otp",
  "/passkey/verify-authentication": "passkey",
};

export function authMethodForPath(path: string | undefined): AuthMethod | null {
  if (!path) return null;
  return Object.hasOwn(SESSION_CREATING_PATHS, path) ? SESSION_CREATING_PATHS[path] : null;
}
