import { asc, count, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { passkey } from "@/lib/db/schema";
import type { PasskeyRow } from "./types";

export async function countPasskeys(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(passkey)
    .where(eq(passkey.userId, userId));
  return row?.n ?? 0;
}

export function listPasskeys(db: Db, userId: string): Promise<PasskeyRow[]> {
  return db
    .select({
      id: passkey.id,
      name: passkey.name,
      createdAt: passkey.createdAt,
      lastUsedAt: passkey.lastUsedAt,
    })
    .from(passkey)
    .where(eq(passkey.userId, userId))
    .orderBy(asc(passkey.createdAt));
}
