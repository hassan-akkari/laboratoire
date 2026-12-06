import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth-schema";

export * from "./auth-schema";
export { authThrottle } from "@laboratoire/auth/schema";

// All ids are uuid, auth tables included. Users are never hard-deleted in v1,
// so FKs to `user` are `restrict` (spec §5.3).

export const vendorStatus = pgEnum("vendor_status", [
  "draft",
  "pending_review",
  "approved",
  "suspended",
  "rejected",
]);
export const vendorRole = pgEnum("vendor_role", ["owner", "manager", "staff"]);
export const storefrontStyle = pgEnum("storefront_style", [
  "editorial",
  "warm",
  "bold",
]);
export const listingKind = pgEnum("listing_kind", ["service"]);
export const listingStatus = pgEnum("listing_status", [
  "draft",
  "published",
  "paused",
  "removed",
  "archived",
]);
export const priceModel = pgEnum("price_model", [
  "fixed",
  "from",
  "range",
  "quote",
]);
export const delivery = pgEnum("delivery", ["onsite", "remote", "both"]);
export const bookingStatus = pgEnum("booking_status", [
  "pending",
  "confirmed",
  "declined",
  "completed",
  "cancelled",
]);
export const reviewStatus = pgEnum("review_status", ["published", "hidden"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const SLUG_FORMAT = sql.raw("'^[a-z0-9]+(-[a-z0-9]+)*$'");

export const vendors = pgTable(
  "vendors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    displayName: text("display_name").notNull(),
    tagline: text("tagline"),
    description: text("description"),
    logoUrl: text("logo_url"),
    coverUrl: text("cover_url"),
    timezone: text("timezone").notNull(),
    locale: text("locale").notNull().default("en"),
    status: vendorStatus("status").notNull().default("draft"),
    storefrontStyle: storefrontStyle("storefront_style")
      .notNull()
      .default("bold"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    websiteUrl: text("website_url"),
    instagramUrl: text("instagram_url"),
    reviewedBy: uuid("reviewed_by").references(() => user.id, {
      onDelete: "restrict",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    ...timestamps,
  },
  (t) => [
    check("vendors_slug_format", sql`${t.slug} ~ ${SLUG_FORMAT}`),
    index("vendors_status_idx").on(t.status),
    index("vendors_reviewed_by_idx").on(t.reviewedBy),
  ],
);

export const vendorMembers = pgTable(
  "vendor_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    role: vendorRole("role").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("vendor_members_vendor_user_uq").on(t.vendorId, t.userId),
    unique("vendor_members_one_vendor_per_user").on(t.userId),
    uniqueIndex("vendor_members_one_owner")
      .on(t.vendorId)
      .where(sql`${t.role} = 'owner'`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "restrict",
    }),
    slug: text("slug").notNull().unique(),
    icon: text("icon"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("categories_parent_id_idx").on(t.parentId)],
);

export const categoryTranslations = pgTable(
  "category_translations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    ...timestamps,
  },
  (t) => [unique("category_translations_uq").on(t.categoryId, t.locale)],
);

export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    kind: listingKind("kind").notNull().default("service"),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    summary: text("summary"),
    description: text("description"),
    status: listingStatus("status").notNull().default("draft"),
    priceModel: priceModel("price_model").notNull(),
    priceFromMinor: integer("price_from_minor"),
    priceToMinor: integer("price_to_minor"),
    currency: text("currency").notNull().default("EUR"),
    delivery: delivery("delivery").notNull(),
    durationMin: integer("duration_min"),
    details: jsonb("details").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [
    unique("listings_vendor_slug_uq").on(t.vendorId, t.slug),
    check("listings_slug_format", sql`${t.slug} ~ ${SLUG_FORMAT}`),
    check(
      "listings_price_nonneg",
      sql`(${t.priceFromMinor} IS NULL OR ${t.priceFromMinor} >= 0) AND (${t.priceToMinor} IS NULL OR ${t.priceToMinor} >= 0)`,
    ),
    check(
      "listings_price_order",
      sql`${t.priceToMinor} IS NULL OR ${t.priceFromMinor} IS NULL OR ${t.priceToMinor} >= ${t.priceFromMinor}`,
    ),
    check(
      "listings_price_quote_null",
      sql`(${t.priceFromMinor} IS NULL) = (${t.priceModel} = 'quote')`,
    ),
    index("listings_status_category_idx").on(t.status, t.categoryId),
    index("listings_vendor_id_idx").on(t.vendorId),
    index("listings_category_id_idx").on(t.categoryId),
  ],
);

export const listingMedia = pgTable(
  "listing_media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    alt: text("alt"),
    sortOrder: integer("sort_order").notNull().default(0),
    isCover: boolean("is_cover").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("listing_media_one_cover")
      .on(t.listingId)
      .where(sql`${t.isCover}`),
    index("listing_media_listing_id_idx").on(t.listingId),
  ],
);

export const serviceAreas = pgTable(
  "service_areas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "cascade" }),
    country: text("country").notNull(),
    city: text("city").notNull(),
    // Lower-cased, accent-stripped, trimmed `city`; maintained by application code.
    cityKey: text("city_key").notNull(),
    postalCode: text("postal_code"),
    lat: numeric("lat"),
    lng: numeric("lng"),
    radiusKm: integer("radius_km"),
    ...timestamps,
  },
  (t) => [
    index("service_areas_country_city_key_idx").on(t.country, t.cityKey),
    index("service_areas_country_city_idx").on(t.country, t.city),
    index("service_areas_vendor_id_idx").on(t.vendorId),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "restrict" }),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "restrict" }),
    buyerId: uuid("buyer_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    listingTitle: text("listing_title").notNull(),
    priceModel: priceModel("price_model").notNull(),
    priceFromMinor: integer("price_from_minor"),
    priceToMinor: integer("price_to_minor"),
    currency: text("currency").notNull().default("EUR"),
    agreedAmountMinor: integer("agreed_amount_minor"),
    status: bookingStatus("status").notNull().default("pending"),
    preferredDate: date("preferred_date", { mode: "string" }).notNull(),
    preferredTime: time("preferred_time"),
    notes: text("notes"),
    contactPhone: text("contact_phone"),
    idempotencyKey: text("idempotency_key").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("bookings_idempotency_uq").on(t.buyerId, t.idempotencyKey),
    index("bookings_vendor_created_idx").on(t.vendorId, t.createdAt.desc()),
    index("bookings_buyer_created_idx").on(t.buyerId, t.createdAt.desc()),
    index("bookings_listing_id_idx").on(t.listingId),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "restrict" }),
    vendorId: uuid("vendor_id")
      .notNull()
      .references(() => vendors.id, { onDelete: "restrict" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    rating: smallint("rating").notNull(),
    body: text("body"),
    status: reviewStatus("status").notNull().default("published"),
    ...timestamps,
  },
  (t) => [
    unique("reviews_booking_uq").on(t.bookingId),
    check("reviews_rating_range", sql`${t.rating} BETWEEN 1 AND 5`),
    index("reviews_listing_id_idx").on(t.listingId),
    index("reviews_vendor_id_idx").on(t.vendorId),
    index("reviews_author_id_idx").on(t.authorId),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [
    index("audit_events_created_at_idx").on(t.createdAt.desc()),
    index("audit_events_actor_id_idx").on(t.actorId),
  ],
);

export type Vendor = typeof vendors.$inferSelect;
export type VendorMember = typeof vendorMembers.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type CategoryTranslation = typeof categoryTranslations.$inferSelect;
export type Listing = typeof listings.$inferSelect;
export type ListingMedia = typeof listingMedia.$inferSelect;
export type ServiceArea = typeof serviceAreas.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
