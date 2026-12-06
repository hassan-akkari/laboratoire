// Relative import: lib/auth.ts loads this module through lib/db/client.ts and
// the Better Auth CLI that loads lib/auth.ts does not resolve path aliases.
import { describeError } from "../error-text";

type ErrorSource = { on(event: "error", listener: (err: Error) => void): unknown };

/**
 * A `pg` Pool emits `error` when an idle pooled client loses its connection
 * (for example when the server closes it). With no listener Node treats that
 * as an uncaught error and the process exits; with one, the pool drops the
 * broken client and the next query opens a new connection.
 */
export function attachPoolErrorLogger(
  pool: ErrorSource,
  log: (line: string) => void = (line) => console.error(line),
  secrets?: (string | undefined)[],
): void {
  pool.on("error", (err) => {
    log(`[db] idle client error: ${describeError(err, secrets)}`);
  });
}
