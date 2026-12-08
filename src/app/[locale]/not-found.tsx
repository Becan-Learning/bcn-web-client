import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import NotFoundContent from "./not-found-content";

/* ⚠️ **اللغة من `params` لا من الطلب.** `[locale]` مسار مُسبَق البناء،
   فيُرسم مقطعٌ غير معروف (`/robots.txt` · `/foo.bar` — المنقوطة لا يمرّ
   بها `proxy.ts`) رسمًا ثابتًا عند الطلب. و`getTranslations` بلا لغة
   تقرأ لغة الطلب من الترويسات، فيرمي Next «Page changed from static to
   dynamic at runtime» ويجيب 500 بدل 404. نمرّر اللغة صراحةً؛ وغير
   المعروفة تأخذ الافتراضية، وهي لغة شاشة الـ404 الجذرية (`not-found.tsx`)
   التي ترسمها. وبهذا يبقى عنوان `/en/…` إنجليزيًا حتى بلا `proxy`. */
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
