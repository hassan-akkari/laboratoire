import { z } from "zod";
import { delivery, priceModel } from "@/lib/db/schema";
import { isValidSlug } from "@/lib/slug";
import { parseMinor } from "./price";
import { VENDOR_STATUS_TARGETS } from "./types";

// No vendorId, status, kind or owner: those never come from a form.
export const listingSchema = z
  .object({
    title: z.string().trim().min(3, "Use at least 3 characters.").max(120, "Use at most 120 characters."),
    slug: z
      .string()
      .trim()
      .refine(isValidSlug, "Use 3-60 lowercase letters, digits and single hyphens (not a reserved word)."),
    summary: z.string().trim().max(200, "Use at most 200 characters.").default(""),
    description: z.string().trim().max(5000, "Use at most 5000 characters.").default(""),
    categoryId: z.uuid("Choose a category."),
    priceModel: z.enum(priceModel.enumValues),
    priceFrom: z.string().trim().default(""),
    priceTo: z.string().trim().default(""),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Use a three-letter currency code.")
      .default("EUR"),
    delivery: z.enum(delivery.enumValues),
    durationMin: z
      .union([z.string(), z.number()])
      .optional()
      .transform((v) => (v === undefined || v === "" ? undefined : Number(v)))
      .pipe(
        z
          .number("Use whole minutes.")
          .int("Use whole minutes.")
          .min(5, "At least 5 minutes.")
          .max(1440, "At most 1440 minutes.")
          .optional(),
      ),
  })
  .transform((v, ctx) => {
    const bad = (path: "priceFrom" | "priceTo", message: string) => {
      ctx.issues.push({ code: "custom", message, path: [path], input: v[path] });
    };
    let priceFromMinor: number | null = null;
    let priceToMinor: number | null = null;
    // Mirrors listings_price_quote_null / _price_order / _price_nonneg.
    if (v.priceModel !== "quote") {
      priceFromMinor = parseMinor(v.priceFrom);
      if (priceFromMinor === null) {
        bad("priceFrom", v.priceFrom ? "Use a number with at most 2 decimals." : "Enter a price.");
      }
      if (v.priceModel === "range") {
        priceToMinor = parseMinor(v.priceTo);
        if (priceToMinor === null) {
          bad("priceTo", v.priceTo ? "Use a number with at most 2 decimals." : "Enter the upper price.");
        } else if (priceFromMinor !== null && priceToMinor < priceFromMinor) {
          bad("priceTo", "The upper price must not be below the lower price.");
        }
      }
    }
    return {
      title: v.title,
      slug: v.slug,
      summary: v.summary,
      description: v.description,
      categoryId: v.categoryId,
      priceModel: v.priceModel,
      priceFromMinor,
      priceToMinor,
      currency: v.currency,
      delivery: v.delivery,
      durationMin: v.durationMin,
    };
  });

export type ListingInput = z.input<typeof listingSchema>;
export type ListingData = z.output<typeof listingSchema>;

export const mediaItemSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048, "The URL is too long.")
    .refine((v) => {
      try {
        const u = new URL(v);
        return u.protocol === "https:" && u.hostname.length > 0;
      } catch {
        return false;
      }
    }, "Use a full https:// URL."),
  alt: z.string().trim().max(200, "Use at most 200 characters.").default(""),
  isCover: z.boolean(),
});

export const mediaListSchema = z
  .array(mediaItemSchema)
  .max(12, "Use at most 12 images.")
  .refine(
    (items) => items.length === 0 || items.filter((i) => i.isCover).length === 1,
    "Choose exactly one cover image.",
  );

export type MediaInput = z.input<typeof mediaItemSchema>;

export const statusTargetSchema = z.enum(VENDOR_STATUS_TARGETS);
