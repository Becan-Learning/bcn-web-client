import { NextIntlClientProvider } from "next-intl";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { DirectionProvider } from "@/components/direction-provider";
import messages from "../../messages/ar.json";
import { elMessiri, ibmPlexSansArabic } from "./fonts";
import LocaleNotFound from "./[locale]/not-found";
import "@/styles/globals.css";

/* الطلبات المستثناة من proxy قد تصل بلا لغة؛ تُعرض شاشة 404 بالعربية.

   ⚠️ **الخصائص الأربع على المزوّد (`messages` · `timeZone` · `now` ·
   `formats`) ليست زينة.** Next يرسم عنصر الـ404 داخل شجرة كل صفحة،
   والمزوّد مكوّن خادم يقرأ ما لم يُمرَّر له من إعداد الطلب
   (`i18n/request.ts`)، وهذا يقرأ ترويسات الطلب — فتصير كل صفحة في
   التطبيق ديناميكية (ƒ) ولو لم تقرأ هي شيئًا. تمريرها كلها يُبقي
   الصفحات الثابتة ثابتة؛ ويحرسه `not-found.test.tsx`.

   والقيم ثابتة لأن شاشة الـ404 لا تنسّق تاريخًا ولا زمنًا نسبيًّا:
   `timeZone` هي منطقة الخادم التي يرثها مزوّد `[locale]/layout.tsx`
   (UTC على Vercel)، و`now` قيمة جامدة لا لحظة البناء: لحظة مخبوزة في
   صفحة ثابتة تبلى، وإن احتاجت الشاشة يومًا زمنًا نسبيًّا فمكانه
   مكوّن عميل لا هذا المزوّد. */
const NOT_FOUND_TIME_ZONE = "UTC";
const NOT_FOUND_NOW = new Date(0);
const NOT_FOUND_FORMATS = {};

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
          messages={messages}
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
