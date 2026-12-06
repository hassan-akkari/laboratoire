"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { DEFAULT_LOCALE, isLocale, localePath, type Locale } from "@/lib/i18n";
import {
  createListing,
  replaceListingMedia,
  setListingStatus,
  updateListing,
} from "./service";
import {
  LISTING_FIELDS,
  MEDIA_FIELDS,
  MEDIA_ROWS,
  nextFormState,
  type ListingFormState,
} from "./formState";
import type { FormState } from "./types";
import { VENDOR_STATUS_TARGETS } from "./types";

// Each action re-checks the caller on the server and passes the raw fields to
// the service, which validates them with zod. The vendor id comes from the
// session context; the listing id from the form is only used together with it.

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function localeOf(fd: FormData): Locale {
  const v = text(fd, "locale");
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

function listingFields(fd: FormData) {
  return {
    title: text(fd, "title"),
    slug: text(fd, "slug"),
    summary: text(fd, "summary"),
    description: text(fd, "description"),
    categoryId: text(fd, "categoryId"),
    priceModel: text(fd, "priceModel") as "fixed",
    priceFrom: text(fd, "priceFrom"),
    priceTo: text(fd, "priceTo"),
    currency: text(fd, "currency") || "EUR",
    delivery: text(fd, "delivery") as "onsite",
    durationMin: text(fd, "durationMin"),
  };
}

export async function createListingAction(
  _prev: ListingFormState,
  fd: FormData,
): Promise<ListingFormState> {
  const locale = localeOf(fd);
  const ctx = await requireVendorMember(locale, "manager");
  const res = await createListing(getDb(), ctx, listingFields(fd));
  if (!res.ok) return nextFormState(res, fd, LISTING_FIELDS);
  revalidatePath("/[locale]/vendor/listings", "page");
  redirect(localePath(locale, `/vendor/listings/${res.data.id}`));
}

export async function updateListingAction(
  _prev: ListingFormState,
  fd: FormData,
): Promise<ListingFormState> {
  const ctx = await requireVendorMember(localeOf(fd), "manager");
  const res = await updateListing(getDb(), ctx, text(fd, "listingId"), listingFields(fd));
  if (!res.ok) return nextFormState(res, fd, LISTING_FIELDS);
  revalidatePath("/[locale]/vendor/listings", "layout");
  return { ok: true };
}

export async function setListingStatusAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const ctx = await requireVendorMember(localeOf(fd), "manager");
  const to = text(fd, "to");
  const target = VENDOR_STATUS_TARGETS.find((s) => s === to);
  if (!target) return { ok: false, error: "That status is not available." };
  const res = await setListingStatus(getDb(), ctx, text(fd, "listingId"), target);
  if (!res.ok) return res;
  revalidatePath("/[locale]/vendor/listings", "layout");
  return { ok: true };
}

export async function replaceMediaAction(
  _prev: ListingFormState,
  fd: FormData,
): Promise<ListingFormState> {
  const ctx = await requireVendorMember(localeOf(fd), "manager");
  const cover = text(fd, "cover");
  const items: { url: string; alt: string; isCover: boolean }[] = [];
  for (let i = 0; i < MEDIA_ROWS; i++) {
    const url = text(fd, `mediaUrl_${i}`).trim();
    if (!url) continue;
    items.push({ url, alt: text(fd, `mediaAlt_${i}`), isCover: cover === String(i) });
  }
  const res = await replaceListingMedia(getDb(), ctx, text(fd, "listingId"), items);
  if (!res.ok) return nextFormState(res, fd, MEDIA_FIELDS);
  revalidatePath("/[locale]/vendor/listings", "layout");
  return { ok: true };
}
