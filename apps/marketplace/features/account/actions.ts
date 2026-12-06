"use server";

import { isAPIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import type { ActionResult } from "./types";

// Each call goes through Better Auth with the caller's cookies, so its session
// checks, ownership checks and the admin passkey rules (createAuth hooks) apply.

async function run(fn: (h: Headers) => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn(await headers());
  } catch (e) {
    if (isAPIError(e)) return { ok: false, error: e.message || "Request refused." };
    throw e;
  }
  revalidatePath("/[locale]/account", "page");
  return { ok: true };
}

export async function renamePasskey(id: string, name: string): Promise<ActionResult> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Enter a name." };
  return run((h) => auth.api.updatePasskey({ headers: h, body: { id, name: trimmed } }));
}

export async function removePasskey(id: string): Promise<ActionResult> {
  return run((h) => auth.api.deletePasskey({ headers: h, body: { id } }));
}

export async function signOutOtherSessions(): Promise<ActionResult> {
  return run((h) => auth.api.revokeOtherSessions({ headers: h }));
}
