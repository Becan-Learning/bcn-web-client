import type { Metadata } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { pickMessages } from "@/i18n/segments";
import { elMessiri, ibmPlexSansArabic } from "@/app/fonts";
import { DirectionProvider } from "@/components/direction-provider";
import { directionOf } from "@/i18n/direction";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "@/styles/globals.css";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/* ⚠️ **No `notFound()` here.** When an unknown segment (`/foo.bar`) throws
   from its page or from the `generateMetadata` plan, Next recomputes the
   metadata in 404 mode and calls `generateMetadata` for every plan a
   second time; if this plan throws as well, the whole title is dropped and
   the title of `not-found.tsx` never arrives. So it returns an empty value
   for an unknown language, and the component below throws the 404. */
export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  /* What a client reads on every page by itself; the rest is added by the segment layout (`i18n/segments.ts`). `locale` is explicit so the request is not read. */
  const messages = pickMessages(await getMessages({ locale }), "[locale]");

  return (
    <html
      lang={locale}
      dir={directionOf(locale)}
      className={`${ibmPlexSansArabic.variable} ${elMessiri.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ground font-sans">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <DirectionProvider>{children}</DirectionProvider>
        </NextIntlClientProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
