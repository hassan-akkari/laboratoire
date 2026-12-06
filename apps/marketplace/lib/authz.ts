import "server-only";
import { isPlatformAdmin, type AppSession } from "@laboratoire/auth";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { localePath, type Locale } from "@/lib/i18n";
import {
  hasRole,
  resolveVendorCtx,
  type AdminCtx,
  type VendorCtx,
  type VendorRole,
  type VendorStatus,
} from "./authz-core";

// Every guard re-validates the session server-side. The proxy's cookie check
// is a courtesy redirect, never the access decision.

/** The one place Better Auth's session is mapped to AppSession. */
export async function getSession(): Promise<AppSession | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  return {
    user: { id: s.user.id, email: s.user.email, role: s.user.role },
    session: { id: s.session.id, authMethod: s.session.authMethod },
  };
}

export async function requireUser(locale: Locale): Promise<AppSession> {
  const session = await getSession();
  if (!session) {
    // Without the original path available here, return to the account area.
    redirect(
      `${localePath(locale, "/sign-in")}?next=${encodeURIComponent(localePath(locale, "/account"))}`,
    );
  }
  return session;
}

export async function requireVendorMember(
  locale: Locale,
  min: VendorRole = "staff",
): Promise<VendorCtx & { vendorStatus: VendorStatus }> {
  const session = await requireUser(locale);
  const ctx = await resolveVendorCtx(getDb(), session.user.id);
  if (!ctx) redirect(localePath(locale, "/sell"));
  if (!hasRole(ctx.role, min)) notFound();
  return ctx;
}

export async function requirePlatformAdmin(locale: Locale): Promise<AdminCtx> {
  const session = await requireUser(locale);
  if (session.user.role !== "admin") notFound();
  // Role alone is not enough: the session itself must come from a passkey.
  if (!isPlatformAdmin(session)) {
    redirect(`${localePath(locale, "/sign-in")}?reason=passkey-required`);
  }
  return { userId: session.user.id, email: session.user.email };
}
