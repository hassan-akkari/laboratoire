import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { authThrottle } from "./schema";

export type ThrottleResult = { allowed: boolean; retryAfterSec: number };
type ThrottleWindow = { count: number; windowStart: Date };

export type ThrottleStore = {
  /** Counts one call against `key` and says whether it is within `limit` per `windowSec`. */
  checkAndCount(
    key: string,
    limit: number,
    windowSec: number,
    now?: Date,
  ): Promise<ThrottleResult>;
};

/**
 * Fixed-window decision. A blocked call is not counted, so the window ends
 * `windowSec` after its first call whatever happens inside it.
 */
export function throttleDecision(
  row: ThrottleWindow | null,
  limit: number,
  windowSec: number,
  now: Date,
): ThrottleResult & { next: ThrottleWindow } {
  const windowEnd = row ? row.windowStart.getTime() + windowSec * 1000 : 0;
  if (!row || now.getTime() >= windowEnd) {
    return { allowed: true, retryAfterSec: 0, next: { count: 1, windowStart: now } };
  }
  if (row.count < limit) {
    return {
      allowed: true,
      retryAfterSec: 0,
      next: { count: row.count + 1, windowStart: row.windowStart },
    };
  }
  return {
    allowed: false,
    retryAfterSec: Math.ceil((windowEnd - now.getTime()) / 1000),
    next: row,
  };
}

type AnyPgDb = PgDatabase<PgQueryResultHKT, Record<string, never>>;

/**
 * Stores the windows in `table`. Each call runs in one transaction that locks
 * the key's row (`SELECT … FOR UPDATE`), so concurrent calls for the same key
 * are counted one after the other.
 */
export function createDrizzleThrottleStore(
  db: unknown,
  table: typeof authThrottle,
): ThrottleStore {
  const pg = db as AnyPgDb;
  return {
    async checkAndCount(key, limit, windowSec, now = new Date()) {
      // Make sure the row exists so it can be locked; epoch start = expired window.
      await pg
        .insert(table)
        .values({ key, count: 0, windowStart: new Date(0) })
        .onConflictDoNothing();
      return pg.transaction(async (tx) => {
        const [row] = await tx
          .select({ count: table.count, windowStart: table.windowStart })
          .from(table)
          .where(eq(table.key, key))
          .for("update");
        const decision = throttleDecision(row ?? null, limit, windowSec, now);
        if (decision.allowed) {
          await tx
            .update(table)
            .set({ count: decision.next.count, windowStart: decision.next.windowStart })
            .where(eq(table.key, key));
        }
        return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec };
      });
    },
  };
}
