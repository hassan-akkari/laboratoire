// Pure helpers for reading the auth environment (no next/* imports, so they are
// unit-tested and safe for the Better Auth CLI, which loads lib/auth.ts).

export const MIN_SECRET_LENGTH = 32;

/** An environment value, with empty or blank strings treated as unset. */
export function envValue(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

/**
 * The secret Better Auth signs cookies and tokens with.
 *
 * With a database configured, auth refuses to start unless BETTER_AUTH_SECRET
 * holds at least 32 characters: Better Auth would otherwise fall back to a
 * public default outside production. Without a database (`next build`, the
 * Better Auth CLI with no env) nothing can sign anyone in, so it is not checked;
 * an unset secret is then replaced by `ephemeral()` (a per-process random value
 * in the app) rather than Better Auth's public default.
 * The error names the variable, never its value.
 */
export function resolveAuthSecret(
  secret: string | undefined,
  dbConfigured: boolean,
  ephemeral: () => string,
): string {
  const value = envValue(secret);
  if (dbConfigured && (value ?? "").length < MIN_SECRET_LENGTH) {
    throw new Error(
      `BETTER_AUTH_SECRET must be set to at least ${MIN_SECRET_LENGTH} random characters when DATABASE_URL is set ` +
        "(generate one with: openssl rand -base64 32). Auth is refused until it is.",
    );
  }
  return value ?? ephemeral();
}
