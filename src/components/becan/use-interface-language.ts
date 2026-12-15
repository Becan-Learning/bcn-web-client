"use client";

import type { Locale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";

export function useInterfaceLanguage() {
  const pathname = usePathname();
  const router = useRouter();

  return function switchLanguage(locale: Locale) {
    /* Save the explicit choice before navigating so the middleware does not send the student back to the previous language. */
    document.cookie = `NEXT_LOCALE=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    router.replace(`${pathname}${window.location.search}${window.location.hash}`, {
      locale,
    });
  };
}
