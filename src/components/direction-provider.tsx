"use client";

import { Direction } from "radix-ui";
import { useLocale } from "next-intl";
import { directionOf } from "@/i18n/direction";

/* Radix direction: dialogs and menus follow the interface language without passing dir to each component.
   A client component because the provider is a React context, and the root layout is a server component. */
export function DirectionProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  return (
    <Direction.Provider dir={directionOf(locale)}>
      {children}
    </Direction.Provider>
  );
}
