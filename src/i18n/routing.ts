import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["ar", "en"],
  defaultLocale: "ar",
  localePrefix: "as-needed",
  alternateLinks: true,
  /* Only an explicit choice is saved: the switcher writes the cookie, per ADR 0002. */
  localeCookie: false,
  localeDetection: false,
});
