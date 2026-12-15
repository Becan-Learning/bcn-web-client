import { NextIntlClientProvider } from "next-intl";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { DirectionProvider } from "@/components/direction-provider";
import allMessages from "../../messages/ar.json";
import { pickNamespaces, ROOT_NOT_FOUND_NAMESPACES } from "@/i18n/segments";
import { elMessiri, ibmPlexSansArabic } from "./fonts";
import LocaleNotFound from "./[locale]/not-found";
import "@/styles/globals.css";

/* Requests excluded from the proxy may arrive without a locale; the 404 screen is shown in Arabic.

   ⚠️ **The four properties on the provider (`messages` · `timeZone` · `now` ·
   `formats`) are not decoration.** Next renders the 404 element inside every page's tree,
   and the provider is a server component that reads whatever is not passed to it from the request config
   (`i18n/request.ts`), which reads the request headers — so every page in the
   app becomes dynamic (ƒ) even if it reads nothing itself. Passing them all keeps
   the static pages static; and `not-found.test.tsx` guards it.

   The values are fixed because the 404 screen formats no date and no relative time:
   `timeZone` is the server's zone that the `[locale]/layout.tsx` provider inherits
   (UTC on Vercel), and `now` is a frozen value, not the build moment: a moment baked into
   a static page goes stale, and if the screen ever needs a relative time its place is
   a client component, not this provider. */
const NOT_FOUND_TIME_ZONE = "UTC";
const NOT_FOUND_NOW = new Date(0);
const NOT_FOUND_FORMATS = {};
/* What the client components read in the 404 element alone (`ROOT_NOT_FOUND_NAMESPACES` in `i18n/segments.ts`, computed by the test from
   the imports). It is shipped in every page's payload, so every byte here is paid everywhere. */
const NOT_FOUND_MESSAGES = pickNamespaces(allMessages, ROOT_NOT_FOUND_NAMESPACES);

export default function NotFound() {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${ibmPlexSansArabic.variable} ${elMessiri.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ground font-sans">
        <NextIntlClientProvider
          locale="ar"
          messages={NOT_FOUND_MESSAGES}
          timeZone={NOT_FOUND_TIME_ZONE}
          now={NOT_FOUND_NOW}
          formats={NOT_FOUND_FORMATS}
        >
          <DirectionProvider>
            <LocaleNotFound />
          </DirectionProvider>
        </NextIntlClientProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
