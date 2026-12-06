import { and, eq } from "drizzle-orm";
import { normalizeEmail } from "@laboratoire/auth";
import { countPasskeys } from "@/features/account/queries";
import { writeAudit } from "@/features/vendors/service";
import type { Result } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { user } from "@/lib/db/schema";
import { describeError } from "@/lib/error-text";

// The only code that changes `user.role`. Run from a terminal:
//   tsx --env-file=.env.local scripts/admin.ts grant|revoke <email>
// There is no web endpoint, action or environment list for this.

// Audit actor: the spec names none for CLI changes, so the affected user is
// recorded as actor and the row is tagged with via: "cli".

async function setRole(
  db: Db,
  rawEmail: string,
  from: "user" | "admin",
  to: "user" | "admin",
): Promise<Result> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, error: "An email address is required." };

  return db.transaction(async (tx): Promise<Result> => {
    const [row] = await tx
      .select({ id: user.id, email: user.email, role: user.role })
      .from(user)
      .where(eq(user.email, email));
    if (!row) return { ok: false, error: "No user with that email. They must sign in first." };
    if (row.role !== from) {
      return {
        ok: false,
        error: to === "admin" ? "That user is already an admin." : "That user is not an admin.",
      };
    }
    if (to === "admin" && (await countPasskeys(tx as unknown as Db, row.id)) < 1) {
      return { ok: false, error: "That user has no passkey. They must add one first." };
    }
    const updated = await tx
      .update(user)
      .set({ role: to })
      .where(and(eq(user.id, row.id), eq(user.role, from)))
      .returning({ id: user.id });
    if (updated.length === 0) return { ok: false, error: "The role changed in the meantime." };
    await writeAudit(tx, {
      actorId: row.id,
      actorEmail: row.email,
      action: to === "admin" ? "admin.granted" : "admin.revoked",
      entityType: "user",
      entityId: row.id,
      metadata: { via: "cli" },
    });
    return { ok: true, data: undefined };
  });
}

export function grantAdmin(db: Db, email: string): Promise<Result> {
  return setRole(db, email, "user", "admin");
}

export function revokeAdmin(db: Db, email: string): Promise<Result> {
  return setRole(db, email, "admin", "user");
}

async function main(argv: string[]): Promise<number> {
  const [cmd, email] = argv;
  if ((cmd !== "grant" && cmd !== "revoke") || !email) {
    console.error("Usage: admin.ts grant|revoke <email>");
    return 1;
  }
  const { getDb } = await import("@/lib/db/client");
  let res: Result;
  try {
    const db = getDb();
    res = cmd === "grant" ? await grantAdmin(db, email) : await revokeAdmin(db, email);
  } catch (e) {
    // The cause (message and Postgres code) without any connection string.
    console.error(
      `Failed: could not complete the change: ${describeError(e)}. Check the database settings.`,
    );
    return 1;
  }
  if (res.ok) {
    const who = normalizeEmail(email);
    console.log(`OK: admin ${cmd === "grant" ? "granted to" : "revoked from"} ${who}`);
    return 0;
  }
  console.error(`Refused: ${res.error}`);
  return 1;
}

// Runs only when this file is the entry point, never when imported by a test.
const entry = process.argv[1] ?? "";
if (/[\\/]admin\.ts$/.test(entry) && !process.env.VITEST) {
  void main(process.argv.slice(2)).then((code) => process.exit(code));
}
