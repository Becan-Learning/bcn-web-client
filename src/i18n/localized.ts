import type { Locale } from "next-intl";

/** Text of a data record in the interface language, without changing the identifier or the code. */
export type Localized = Record<Locale, string>;

export function localize(value: Localized, locale: Locale): string {
  return value[locale];
}
