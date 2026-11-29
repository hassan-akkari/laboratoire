export const LOCALES = ["en"] as const;
export const DEFAULT_LOCALE = "en";

export type Locale = (typeof LOCALES)[number];

export function isLocale(v: string): v is Locale {
  return (LOCALES as readonly string[]).includes(v);
}

const en = {
  "app.name": "Marketplace",
  "nav.signIn": "Sign in",
  "home.title": "Marketplace",
  "home.placeholder": "The marketplace is under construction.",
} as const;

export type DictKey = keyof typeof en;

const dictionaries: Record<Locale, Record<DictKey, string>> = { en };

export function t(locale: Locale, key: DictKey): string {
  return dictionaries[locale][key];
}

export function localePath(locale: Locale, path: string): string {
  const rest = path === "/" ? "" : path.startsWith("/") ? path : `/${path}`;
  return `/${locale}${rest}`;
}
