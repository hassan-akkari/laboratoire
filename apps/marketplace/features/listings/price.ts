const MAX_MINOR = 2_147_483_647; // integer column ceiling

/**
 * Exact decimal-string to minor-unit conversion (no floating point).
 * Accepts digits with an optional "." and one or two decimals; anything else
 * (sign, exponent, comma, 3+ decimals, empty) returns null.
 */
export function parseMinor(input: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const minor = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_MINOR ? minor : null;
}
