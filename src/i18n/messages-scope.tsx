"use client";

import { NextIntlClientProvider, useLocale } from "next-intl";
import type { Messages } from "./segments";

/* Nested messages provider: replaces the root provider's messages with the segment's list (`segments.ts`). Deliberately a client component: the server version
   of `NextIntlClientProvider` reads the request config (headers) for anything not passed to it, which makes a static page dynamic.
   The client version reads nothing: `IntlProvider` inherits `timeZone`, `now` and `formats` (and `onError`) from the root
   provider when they are not passed (`use-intl`: `prevContext?.…`), and the locale comes from `useLocale()`. */
export function MessagesScope({ messages, children }: { messages: Partial<Messages>; children: React.ReactNode }) {
  const locale = useLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
