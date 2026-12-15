import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { NotFoundContent } from "./not-found-content";

/* ⚠️ **The locale comes from `params`, not from the request.** `[locale]` is
   a prebuilt route, so an unknown segment (`/robots.txt` · `/foo.bar` —
   a path with a dot does not pass through `proxy.ts`) is rendered
   statically on request. And `getTranslations` without a locale reads the
   request locale from the headers, so Next throws "Page changed from
   static to dynamic at runtime" and returns a 500 instead of a 404. We
   pass the locale explicitly; an unknown one takes the default, which is
   the language of the root 404 screen (`not-found.tsx`) that renders it.
   This keeps the title of `/en/…` in English even without `proxy`. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
    namespace: "NotFound",
  });
  return { title: t("metadataTitle") };
}

export default function NotFound() {
  return <NotFoundContent />;
}
