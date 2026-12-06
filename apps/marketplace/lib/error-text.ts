// Turns a caught error into one line that is safe to print from scripts and
// server logs: its message and its code (Postgres errors carry one), with any
// configured connection string and any postgres:// URL masked.

const POSTGRES_URL = /\b(postgres(?:ql)?):\/\/[^\s'"]+/gi;

export function describeError(
  e: unknown,
  secrets: (string | undefined)[] = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED],
): string {
  if (!(e instanceof Error)) return "unknown error";
  let text = e.message || e.name;
  for (const s of secrets) {
    if (s) text = text.split(s).join("[redacted]");
  }
  text = text.replace(POSTGRES_URL, "$1://[redacted]");
  const code = (e as { code?: unknown }).code;
  return typeof code === "string" || typeof code === "number" ? `${text} (code ${code})` : text;
}
