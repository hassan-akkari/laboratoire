import type { priceModel } from "./db/schema";
import type { Locale } from "./i18n";

export type PriceModel = (typeof priceModel.enumValues)[number];

export function formatPrice(
  l: {
    priceModel: PriceModel;
    priceFromMinor: number | null;
    priceToMinor: number | null;
    currency: string;
  },
  locale: Locale,
): string {
  if (l.priceModel === "quote" || l.priceFromMinor === null) return "On request";
  const fmt = new Intl.NumberFormat(locale, { style: "currency", currency: l.currency });
  const from = fmt.format(l.priceFromMinor / 100);
  switch (l.priceModel) {
    case "fixed":
      return from;
    case "range":
      if (l.priceToMinor !== null) return `${from} – ${fmt.format(l.priceToMinor / 100)}`;
      return `from ${from}`;
    case "from":
      return `from ${from}`;
  }
}
