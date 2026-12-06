import { safeNext } from "@laboratoire/auth";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import { SIGN_IN_NOTICES, signInReason } from "@/lib/sign-in-target";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[]; reason?: string | string[] }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { next, reason } = await searchParams;
  const target = safeNext(typeof next === "string" ? next : null);
  // Only a fixed, allow-listed reason picks a fixed notice; URL text is never shown.
  const allowedReason = signInReason(reason);

  return (
    <main className="mx-auto flex max-w-sm flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      {allowedReason ? (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {SIGN_IN_NOTICES[allowedReason]}
        </p>
      ) : null}
      <SignInForm next={target === "/" ? `/${locale}` : target} />
    </main>
  );
}
