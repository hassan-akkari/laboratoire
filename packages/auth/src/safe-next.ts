export function safeNext(next: string | null | undefined): string {
  if (typeof next !== "string" || next === "") return "/";
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return "/";
  if (next === "/") return next;
  if (/^\/[^/\\]/.test(next)) return next;
  return "/";
}
