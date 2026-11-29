export const RESERVED_SLUGS: readonly string[] = [
  "admin",
  "vendor",
  "sell",
  "account",
  "api",
  "sign-in",
  "c",
  "v",
  "en",
  "it",
  "fr",
  "de",
];

function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "");
}

export function slugify(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isValidSlug(s: string): boolean {
  return (
    s.length >= 3 &&
    s.length <= 60 &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) &&
    !RESERVED_SLUGS.includes(s)
  );
}

export function cityKey(input: string): string {
  return stripDiacritics(input.trim()).toLowerCase().replace(/\s+/g, " ");
}
