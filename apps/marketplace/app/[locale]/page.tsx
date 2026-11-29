import { notFound } from "next/navigation";
import { isLocale, t } from "@/lib/i18n";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-semibold">{t(locale, "home.title")}</h1>
      <p className="mt-2 text-muted-foreground">
        {t(locale, "home.placeholder")}
      </p>
    </main>
  );
}
