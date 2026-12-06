"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n";
import { categorySchema, fromZod } from "./schemas";
import {
  createCategory,
  deleteCategory,
  reorderCategories,
  setCategoryActive,
  updateCategory,
} from "./service";
import type { FormState } from "./types";

// Each action: requirePlatformAdmin first, then zod, then the service. The
// admin's id and email come from that context, never from the form.

function text(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function localeOf(fd: FormData): Locale {
  const v = text(fd, "locale");
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

function done(res: { ok: boolean; error?: string; field?: string }): FormState {
  if (res.ok) revalidatePath("/[locale]/admin/categories", "page");
  return res.ok ? { ok: true } : { ok: false, error: res.error, field: res.field };
}

function fields(fd: FormData) {
  return {
    slug: text(fd, "slug"),
    name: text(fd, "name"),
    description: text(fd, "description"),
    icon: text(fd, "icon"),
    parentId: text(fd, "parentId"),
  };
}

export async function createCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  const parsed = categorySchema.safeParse(fields(fd));
  if (!parsed.success) return fromZod(parsed.error);
  return done(await createCategory(getDb(), ctx, parsed.data));
}

export async function updateCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  const parsed = categorySchema.safeParse(fields(fd));
  if (!parsed.success) return fromZod(parsed.error);
  return done(await updateCategory(getDb(), ctx, text(fd, "id"), parsed.data));
}

export async function setCategoryActiveAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  return done(await setCategoryActive(getDb(), ctx, text(fd, "id"), text(fd, "active") === "true"));
}

export async function reorderCategoriesAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  const ids = fd.getAll("orderedIds").filter((v): v is string => typeof v === "string");
  return done(await reorderCategories(getDb(), ctx, ids));
}

export async function deleteCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requirePlatformAdmin(localeOf(fd));
  return done(await deleteCategory(getDb(), ctx, text(fd, "id")));
}
