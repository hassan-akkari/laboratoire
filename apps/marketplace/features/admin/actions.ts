"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n";
import { moderateListing, reviewVendor } from "./service";
import type { ReviewFormState } from "./types";

// Each action: requirePlatformAdmin first; the admin's id and email come from
// that context, never from the form. The service re-validates every input.

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function localeOf(fd: FormData): Locale {
  const v = text(fd, "locale");
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

export async function reviewVendorAction(
  _prev: ReviewFormState,
  fd: FormData,
): Promise<ReviewFormState> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  const to = text(fd, "to");
  const note = text(fd, "note");
  if (to !== "approved" && to !== "rejected" && to !== "suspended") {
    return { ok: false, error: "Invalid request.", note };
  }
  const res = await reviewVendor(getDb(), ctx, text(fd, "vendorId"), to, note);
  if (res.ok) {
    revalidatePath("/[locale]/admin", "layout");
    return { ok: true };
  }
  // Hand the typed note back: React 19 resets uncontrolled fields after the action.
  return { ok: false, error: res.error, field: res.field, note };
}

export async function moderateListingAction(fd: FormData): Promise<void> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  const op = text(fd, "op");
  if (op !== "remove" && op !== "restore") return;
  await moderateListing(getDb(), ctx, text(fd, "listingId"), op);
  revalidatePath("/[locale]/admin", "layout");
}
