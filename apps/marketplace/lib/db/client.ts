import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

/** One type for both `node-postgres` (runtime) and `pglite` (tests) instances. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// IMPORTANT: never throw or open a connection at import time. `next build` imports
// this module with no env; the pool is created lazily on the first `getDb()` call.
/** True when a database is configured. Use to render a setup state. */
export const dbReady = Boolean(process.env.DATABASE_URL);

let current: Db | undefined;

export function getDb(): Db {
  if (current) return current;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  current = drizzle(new Pool({ connectionString: url, max: 5 }), { schema });
  return current;
}

/** Swap the database for tests (an in-process PGlite instance). */
export function setDbForTests(db: Db | undefined): void {
  current = db;
}

export { schema };
