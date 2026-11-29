import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../drizzle",
);

/**
 * In-process Postgres (PGlite) with the real generated migrations applied.
 * Never uses push-style schema sync, so tests exercise the shipped SQL.
 */
export async function createTestDb(): Promise<{
  db: Db;
  close(): Promise<void>;
}> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return { db, close: () => client.close() };
}
