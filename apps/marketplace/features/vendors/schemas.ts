import { z } from "zod";
import { LOCALES } from "@/lib/i18n";
import { isValidSlug } from "@/lib/slug";

const TIMEZONES = new Set(Intl.supportedValuesOf("timeZone"));

// Optional text fields arrive as "" from an untouched form input.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const optionalUrl = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || /^https?:\/\//i.test(v), "Use a full URL starting with https://");

export const slugSchema = z
  .string()
  .trim()
  .refine(isValidSlug, "Use 3-60 lowercase letters, digits and single hyphens (not a reserved word).");

export const timezoneSchema = z
  .string()
  .refine((v) => TIMEZONES.has(v), "Choose a valid time zone.");

export const serviceAreaSchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a two-letter country code."),
  city: z.string().trim().min(1, "Enter a city.").max(80),
  postalCode: optionalText(20),
  radiusKm: z.coerce.number().int().min(1).max(200).optional(),
});

export const createVendorSchema = z
  .object({
    displayName: z.string().trim().min(2, "Use at least 2 characters.").max(80),
    slug: slugSchema,
    description: z.string().trim().max(2000).default(""),
    timezone: timezoneSchema,
    locale: z.enum(LOCALES),
    worksOnSite: z.boolean(),
    area: serviceAreaSchema.optional(),
  })
  .refine((v) => !v.worksOnSite || v.area, {
    path: ["area"],
    message: "Add the area you serve.",
  });

// No status, role, owner or vendor id: those never come from a form.
export const updateVendorSchema = z.object({
  displayName: z.string().trim().min(2, "Use at least 2 characters.").max(80),
  slug: slugSchema,
  tagline: optionalText(140),
  description: z.string().trim().max(2000).optional(),
  timezone: timezoneSchema,
  contactEmail: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.email().safeParse(v).success, "Enter a valid email."),
  contactPhone: optionalText(40),
  websiteUrl: optionalUrl,
  instagramUrl: optionalUrl,
});

export type CreateVendorInput = z.input<typeof createVendorSchema>;
export type UpdateVendorInput = z.input<typeof updateVendorSchema>;
export type ServiceAreaInput = z.input<typeof serviceAreaSchema>;

/** First zod issue as a form-level failure: `field` is the top-level input name. */
export function fromZod(error: z.ZodError): { ok: false; error: string; field?: string } {
  const issue = error.issues[0];
  const field = issue?.path[0];
  return {
    ok: false,
    error: issue?.message ?? "Check the form and try again.",
    field: typeof field === "string" ? field : undefined,
  };
}
