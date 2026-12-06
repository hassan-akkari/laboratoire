"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { nextFormState } from "@/lib/form-state";
import { DEFAULT_LOCALE, isLocale, localePath, type Locale } from "@/lib/i18n";
import { CREATE_VENDOR_FIELDS, PROFILE_FIELDS, SERVICE_AREA_FIELDS } from "./formFields";
import {
  createVendorSchema,
  fromZod,
  serviceAreaSchema,
  updateVendorSchema,
} from "./schemas";
import {
  addServiceArea,
  createVendor,
  removeServiceArea,
  submitForReview,
  updateVendorProfile,
} from "./service";
import type { FormState } from "./types";

// Each action: re-check the caller on the server, validate with zod, call the
// service. Vendor id and user id come from the session context, never the form.
// A failed save echoes the whitelisted fields back so the form keeps the input.

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function localeOf(fd: FormData): Locale {
  const v = text(fd, "locale");
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

function areaFields(fd: FormData) {
  return {
    country: text(fd, "areaCountry"),
    city: text(fd, "areaCity"),
    postalCode: text(fd, "areaPostalCode"),
    radiusKm: text(fd, "areaRadiusKm") || undefined,
  };
}

export async function createVendorAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const locale = localeOf(fd);
  const session = await requireUser(locale);
  const worksOnSite = fd.get("worksOnSite") === "on";
  const parsed = createVendorSchema.safeParse({
    displayName: text(fd, "displayName"),
    slug: text(fd, "slug"),
    description: text(fd, "description"),
    timezone: text(fd, "timezone"),
    locale,
    worksOnSite,
    area: worksOnSite ? areaFields(fd) : undefined,
  });
  if (!parsed.success) return nextFormState(fromZod(parsed.error), fd, CREATE_VENDOR_FIELDS);

  const res = await createVendor(getDb(), { userId: session.user.id }, parsed.data);
  if (!res.ok) return nextFormState(res, fd, CREATE_VENDOR_FIELDS);
  revalidatePath("/[locale]/vendor", "layout");
  redirect(localePath(locale, "/vendor"));
}

export async function updateProfileAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const locale = localeOf(fd);
  const ctx = await requireVendorMember(locale, "manager");
  const parsed = updateVendorSchema.safeParse({
    displayName: text(fd, "displayName"),
    slug: text(fd, "slug"),
    tagline: text(fd, "tagline"),
    description: text(fd, "description"),
    timezone: text(fd, "timezone"),
    contactEmail: text(fd, "contactEmail"),
    contactPhone: text(fd, "contactPhone"),
    websiteUrl: text(fd, "websiteUrl"),
    instagramUrl: text(fd, "instagramUrl"),
  });
  if (!parsed.success) return nextFormState(fromZod(parsed.error), fd, PROFILE_FIELDS);

  const res = await updateVendorProfile(getDb(), ctx, parsed.data);
  if (res.ok) revalidatePath("/[locale]/vendor", "layout");
  return nextFormState(res, fd, PROFILE_FIELDS);
}

export async function submitForReviewAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const ctx = await requireVendorMember(localeOf(fd), "owner");
  const res = await submitForReview(getDb(), ctx);
  if (res.ok) revalidatePath("/[locale]/vendor", "layout");
  return res.ok ? { ok: true } : res;
}

export async function addServiceAreaAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const ctx = await requireVendorMember(localeOf(fd), "manager");
  const parsed = serviceAreaSchema.safeParse(areaFields(fd));
  if (!parsed.success) return nextFormState(fromZod(parsed.error), fd, SERVICE_AREA_FIELDS);
  const res = await addServiceArea(getDb(), ctx, parsed.data);
  if (res.ok) revalidatePath("/[locale]/vendor/profile", "page");
  return nextFormState(res, fd, SERVICE_AREA_FIELDS);
}

export async function removeServiceAreaAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const ctx = await requireVendorMember(localeOf(fd), "manager");
  const res = await removeServiceArea(getDb(), ctx, text(fd, "areaId"));
  if (res.ok) revalidatePath("/[locale]/vendor/profile", "page");
  return res.ok ? { ok: true } : res;
}
