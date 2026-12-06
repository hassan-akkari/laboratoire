"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nextFormState, type ListingFormState } from "@/features/listings/formState";
import { requireUser, requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { DEFAULT_LOCALE, isLocale, localePath, type Locale } from "@/lib/i18n";
import { vendorTargetSchema } from "./schemas";
import { cancelBookingAsBuyer, createBooking, transitionBookingAsVendor } from "./service";
import type { FormState } from "./types";

// Each action re-checks the caller on the server. Buyer and vendor ids come
// from the session; the form only carries the booking id and the chosen move.

export const BOOKING_FIELDS = ["preferredDate", "preferredTime", "notes", "contactPhone"] as const;

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function localeOf(fd: FormData): Locale {
  const v = text(fd, "locale");
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

export async function createBookingAction(
  _prev: ListingFormState,
  fd: FormData,
): Promise<ListingFormState> {
  const locale = localeOf(fd);
  const session = await requireUser(locale);
  const res = await createBooking(getDb(), { userId: session.user.id }, {
    listingId: text(fd, "listingId"),
    preferredDate: text(fd, "preferredDate"),
    preferredTime: text(fd, "preferredTime"),
    notes: text(fd, "notes"),
    contactPhone: text(fd, "contactPhone"),
    idempotencyKey: text(fd, "idempotencyKey"),
  });
  if (!res.ok) return nextFormState(res, fd, BOOKING_FIELDS);
  revalidatePath("/[locale]/account/bookings", "page");
  redirect(localePath(locale, "/account/bookings"));
}

export async function transitionBookingAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const ctx = await requireVendorMember(localeOf(fd), "staff");
  const to = vendorTargetSchema.safeParse(text(fd, "to"));
  if (!to.success) return { ok: false, error: "That move is not available." };
  const res = await transitionBookingAsVendor(getDb(), ctx, text(fd, "bookingId"), to.data);
  if (!res.ok) return res;
  revalidatePath("/[locale]/vendor/bookings", "page");
  return { ok: true };
}

export async function cancelBookingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const session = await requireUser(localeOf(fd));
  const res = await cancelBookingAsBuyer(getDb(), { userId: session.user.id }, text(fd, "bookingId"));
  if (!res.ok) return res;
  revalidatePath("/[locale]/account/bookings", "page");
  return { ok: true };
}
