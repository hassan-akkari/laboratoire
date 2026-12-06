import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  categories,
  categoryTranslations,
  listingMedia,
  listings,
  serviceAreas,
  user,
  vendorMembers,
  vendors,
  type Listing,
  type Vendor,
} from "@/lib/db/schema";
import { describeError } from "@/lib/error-text";
import { cityKey } from "@/lib/slug";

// Development tool: starter category tree plus three demo vendors. Run from a
// terminal with `pnpm -F marketplace db:seed`. It refuses in production, only
// inserts rows that are missing (select, then write), and never deletes,
// truncates or updates anything. It never creates an admin and never sets a
// role: demo owners are ordinary users on the reserved example.com domain.

export function seedRefusal(nodeEnv: string | undefined): string | null {
  return nodeEnv === "production"
    ? "Refusing to seed: NODE_ENV is production. The seed is a development tool."
    : null;
}

const TREE: { slug: string; name: string; children: { slug: string; name: string }[] }[] = [
  {
    slug: "home",
    name: "Home",
    children: [
      { slug: "plumbing", name: "Plumbing" },
      { slug: "electrical", name: "Electrical" },
      { slug: "cleaning", name: "Cleaning" },
      { slug: "painting", name: "Painting" },
    ],
  },
  {
    slug: "wellness-beauty",
    name: "Wellness & Beauty",
    children: [
      { slug: "hair", name: "Hair" },
      { slug: "massage", name: "Massage" },
      { slug: "personal-training", name: "Personal training" },
    ],
  },
  {
    slug: "lessons",
    name: "Lessons",
    children: [
      { slug: "languages", name: "Languages" },
      { slug: "music", name: "Music" },
      { slug: "school-tutoring", name: "School tutoring" },
    ],
  },
  {
    slug: "events",
    name: "Events",
    children: [
      { slug: "photography", name: "Photography" },
      { slug: "dj-music", name: "DJ & music" },
      { slug: "catering", name: "Catering" },
    ],
  },
  {
    slug: "professional",
    name: "Professional",
    children: [
      { slug: "design", name: "Design" },
      { slug: "translation", name: "Translation" },
      { slug: "legal-admin", name: "Legal & admin" },
    ],
  },
];

type DemoListing = {
  slug: string;
  title: string;
  summary: string;
  category: string;
  status: Listing["status"];
  delivery: Listing["delivery"];
  priceModel: Listing["priceModel"];
  priceFromMinor: number | null;
  priceToMinor?: number;
  durationMin: number;
  image: string;
};

export type DemoVendor = {
  slug: string;
  displayName: string;
  tagline: string;
  status: Vendor["status"];
  /** Slug of the parent category the vendor works in. */
  parent: string;
  ownerEmail: string;
  ownerName: string;
  city: string;
  listings: DemoListing[];
};

const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;

export const DEMO_VENDORS: DemoVendor[] = [
  {
    slug: "demo-casa-pronta",
    displayName: "Demo Casa Pronta",
    tagline: "Home repairs and advice, on site or by video call.",
    status: "approved",
    parent: "home",
    ownerEmail: "demo-owner-home@example.com",
    ownerName: "Demo Owner (Home)",
    city: "Zurich",
    listings: [
      {
        slug: "leak-repair-visit",
        title: "Leak repair visit",
        summary: "A plumber comes to your home, finds the leak and fixes it.",
        category: "plumbing",
        status: "published",
        delivery: "onsite",
        priceModel: "from",
        priceFromMinor: 9000,
        durationMin: 90,
        image: img("photo-1585704032915-c3400ca199e7"),
      },
      {
        slug: "electrical-safety-call",
        title: "Electrical safety check-in (video call)",
        summary: "Show your fuse box on camera and get a written list of what to check.",
        category: "electrical",
        status: "published",
        delivery: "remote",
        priceModel: "fixed",
        priceFromMinor: 4500,
        durationMin: 30,
        image: img("photo-1621905251189-08b45d6a269e"),
      },
      {
        slug: "draft-demo-listing",
        title: "Draft listing (not public)",
        summary: "A listing the vendor has not published yet.",
        category: "painting",
        status: "draft",
        delivery: "onsite",
        priceModel: "quote",
        priceFromMinor: null,
        durationMin: 120,
        image: img("photo-1562259949-e8e7689d7828"),
      },
    ],
  },
  {
    slug: "demo-studio-calma",
    displayName: "Demo Studio Calma",
    tagline: "Massage and movement, waiting for review.",
    status: "pending_review",
    parent: "wellness-beauty",
    ownerEmail: "demo-owner-wellness@example.com",
    ownerName: "Demo Owner (Wellness)",
    city: "Lugano",
    listings: [
      {
        slug: "relaxing-massage",
        title: "Relaxing massage, 60 minutes",
        summary: "Hidden until an admin approves the vendor.",
        category: "massage",
        status: "published",
        delivery: "onsite",
        priceModel: "fixed",
        priceFromMinor: 8000,
        durationMin: 60,
        image: img("photo-1544161515-4ab6ce6db874"),
      },
    ],
  },
  {
    slug: "demo-lingua-viva",
    displayName: "Demo Lingua Viva",
    tagline: "Language lessons, still a draft.",
    status: "draft",
    parent: "lessons",
    ownerEmail: "demo-owner-lessons@example.com",
    ownerName: "Demo Owner (Lessons)",
    city: "Bern",
    listings: [
      {
        slug: "italian-conversation",
        title: "Italian conversation, 45 minutes",
        summary: "Not public: the vendor is still a draft.",
        category: "languages",
        status: "draft",
        delivery: "remote",
        priceModel: "range",
        priceFromMinor: 3000,
        priceToMinor: 4500,
        durationMin: 45,
        image: img("photo-1546410531-bb4caa6b424d"),
      },
    ],
  },
];

async function ensureCategory(
  db: Db,
  c: { slug: string; name: string; sortOrder: number; parentId: string | null },
): Promise<string> {
  let [row] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, c.slug));
  if (!row) {
    [row] = await db
      .insert(categories)
      .values({ slug: c.slug, parentId: c.parentId, sortOrder: c.sortOrder })
      .returning({ id: categories.id });
  }
  const [t] = await db
    .select({ id: categoryTranslations.id })
    .from(categoryTranslations)
    .where(and(eq(categoryTranslations.categoryId, row.id), eq(categoryTranslations.locale, "en")));
  if (!t) {
    await db.insert(categoryTranslations).values({ categoryId: row.id, locale: "en", name: c.name });
  }
  return row.id;
}

export async function seed(db: Db): Promise<void> {
  const categoryIds = new Map<string, string>();
  let order = 0;
  for (const parent of TREE) {
    const parentId = await ensureCategory(db, {
      slug: parent.slug,
      name: parent.name,
      sortOrder: order++,
      parentId: null,
    });
    categoryIds.set(parent.slug, parentId);
    let childOrder = 0;
    for (const child of parent.children) {
      categoryIds.set(
        child.slug,
        await ensureCategory(db, { slug: child.slug, name: child.name, sortOrder: childOrder++, parentId }),
      );
    }
  }

  for (const v of DEMO_VENDORS) {
    let [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, v.ownerEmail));
    if (!owner) {
      // No role is set: the column default ("user") applies.
      [owner] = await db
        .insert(user)
        .values({ name: v.ownerName, email: v.ownerEmail, emailVerified: true })
        .returning({ id: user.id });
    }

    let [vendor] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.slug, v.slug));
    if (!vendor) {
      [vendor] = await db
        .insert(vendors)
        .values({
          slug: v.slug,
          displayName: v.displayName,
          tagline: v.tagline,
          description: "Demo vendor created by the development seed. Not a real business.",
          timezone: "Europe/Zurich",
          status: v.status,
        })
        .returning({ id: vendors.id });
    }

    const [member] = await db
      .select({ id: vendorMembers.id })
      .from(vendorMembers)
      .where(eq(vendorMembers.userId, owner.id));
    if (!member) {
      await db.insert(vendorMembers).values({ vendorId: vendor.id, userId: owner.id, role: "owner" });
    }

    const key = cityKey(v.city);
    const [area] = await db
      .select({ id: serviceAreas.id })
      .from(serviceAreas)
      .where(and(eq(serviceAreas.vendorId, vendor.id), eq(serviceAreas.cityKey, key)));
    if (!area) {
      await db
        .insert(serviceAreas)
        .values({ vendorId: vendor.id, country: "CH", city: v.city, cityKey: key });
    }

    for (const l of v.listings) {
      let [listing] = await db
        .select({ id: listings.id })
        .from(listings)
        .where(and(eq(listings.vendorId, vendor.id), eq(listings.slug, l.slug)));
      if (!listing) {
        [listing] = await db
          .insert(listings)
          .values({
            vendorId: vendor.id,
            categoryId: categoryIds.get(l.category)!,
            title: l.title,
            slug: l.slug,
            summary: l.summary,
            description: `${l.summary} (Demo content from the development seed.)`,
            status: l.status,
            priceModel: l.priceModel,
            priceFromMinor: l.priceFromMinor,
            priceToMinor: l.priceToMinor ?? null,
            delivery: l.delivery,
            durationMin: l.durationMin,
          })
          .returning({ id: listings.id });
      }
      const [media] = await db
        .select({ id: listingMedia.id })
        .from(listingMedia)
        .where(eq(listingMedia.listingId, listing.id))
        .limit(1);
      if (!media) {
        await db.insert(listingMedia).values({
          listingId: listing.id,
          url: l.image,
          alt: l.title,
          sortOrder: 0,
          isCover: true,
        });
      }
    }
  }
}

async function main(): Promise<number> {
  const refusal = seedRefusal(process.env.NODE_ENV);
  if (refusal) {
    console.error(refusal);
    return 1;
  }
  const { getDb } = await import("@/lib/db/client");
  try {
    await seed(getDb());
  } catch (e) {
    // The cause (message and Postgres code) without any connection string.
    console.error(
      `Seed failed: ${describeError(e)}. Check the database settings and that migrations have been applied.`,
    );
    return 1;
  }
  console.log("Seed done: starter categories and three demo vendors are in place.");
  return 0;
}

// Runs only when this file is the entry point, never when imported by a test.
const entry = process.argv[1] ?? "";
if (/[\\/]seed\.ts$/.test(entry) && !process.env.VITEST) {
  void main().then((code) => process.exit(code));
}
