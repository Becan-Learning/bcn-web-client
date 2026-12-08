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

/* ⚠️ **لا `notFound()` هنا.** حين يرمي مقطعٌ غير معروف (`/foo.bar`) من
   صفحته أو من مخطط `generateMetadata` يعيد Next حساب البيانات الوصفية
   بنمط الـ404 فيستدعي `generateMetadata` لكل مخطط مرة ثانية؛ فإن رمى
   هذا المخطط أيضًا سقط العنوان كلّه ولم يصل عنوان `not-found.tsx`.
   فيُرجِع فارغًا للغة المجهولة، ويرمي المكوّن أدناه الـ404. */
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
  /* ما يقرؤه عميلٌ في كل صفحة وحده؛ والبقية يضيفها تخطيط المقطع (`i18n/segments.ts`). `locale` صريحة كي لا يُقرأ الطلب. */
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
