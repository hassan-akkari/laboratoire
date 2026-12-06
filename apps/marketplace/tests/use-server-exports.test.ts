import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Next.js rejects a "use server" file at runtime (when an action is first
// called) if it exports anything but async functions. Build, typecheck and
// lint do not notice, so this test reads the sources and checks it.

const ROOT = join(__dirname, "..");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** True when the first statement is the "use server" directive (comments skipped). */
function hasUseServer(src: string): boolean {
  const stripped = src.replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
  return /^(["'])use server\1/.test(stripped);
}

/**
 * Every top-level `export ...` line that is not an allowed form. Allowed:
 * `export async function` and `export type` / `export interface` (erased).
 */
function badExports(src: string): string[] {
  const bad: string[] = [];
  for (const line of src.split("\n")) {
    if (!/^export\s/.test(line)) continue;
    if (/^export\s+async\s+function\s/.test(line)) continue;
    if (/^export\s+(type|interface)\s/.test(line) && !/^export\s+type\s*\{/.test(line)) continue;
    bad.push(line.trim());
  }
  return bad;
}

describe('"use server" files', () => {
  const files = ["app", "features", "lib"]
    .flatMap((d) => walk(join(ROOT, d)))
    .filter((f) => hasUseServer(readFileSync(f, "utf8")));

  it("finds the server action files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("export only async functions", () => {
    const offenders = files.flatMap((f) =>
      badExports(readFileSync(f, "utf8")).map((e) => `${relative(ROOT, f)}: ${e}`),
    );
    expect(offenders, `Non-async exports in "use server" files:\n${offenders.join("\n")}`).toEqual(
      [],
    );
  });
});
