import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
// Relative imports only: the Better Auth CLI loads lib/auth.ts, which imports
// this file, and does not resolve path aliases.
import { envValue } from "../auth-env";
import { attachPoolErrorLogger } from "./pool-errors";
import * as schema from "./schema";

/** One type for both `node-postgres` (runtime) and `pglite` (tests) instances. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// IMPORTANT: never throw or open a connection at import time. `next build` imports
// this module with no env; the pool is created lazily on the first `getDb()` call.
/** True when a database is configured (an empty `DATABASE_URL=` counts as unset). */
export const dbReady = envValue(process.env.DATABASE_URL) !== undefined;

// In development every hot reload re-evaluates this module; keeping the
// instance on globalThis stops each reload from opening another pool.
const devCache = globalThis as typeof globalThis & { __marketplaceDb?: Db };

let current: Db | undefined;

export function getDb(): Db {
  if (current) return current;
  if (process.env.NODE_ENV !== "production" && devCache.__marketplaceDb) {
    current = devCache.__marketplaceDb;
    return current;
  }
  const url = envValue(process.env.DATABASE_URL);
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url, max: 5 });
  // Without a listener, an idle client's dropped connection would end the process.
  attachPoolErrorLogger(pool);
  current = drizzle(pool, { schema });
  if (process.env.NODE_ENV !== "production") devCache.__marketplaceDb = current;
  return current;
}

/** Swap the database for tests (an in-process PGlite instance). Never creates a Pool. */
export function setDbForTests(db: Db | undefined): void {
  current = db;
}

export { schema };
