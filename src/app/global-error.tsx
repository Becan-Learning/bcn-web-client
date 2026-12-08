"use client";

import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { elMessiri, ibmPlexSansArabic } from "./fonts";
import "@/styles/globals.css";

/* خطأ يسقط فيه التخطيط نفسه (`[locale]/layout`) فلا تبقى `error.tsx` ولا مزوّد اللغة ولا الرأس:
   هذا الملف يحلّ محلّ التخطيط الجذري، فيحمل `<html>` و`<body>` والخطوط والأنماط بنفسه (كما `not-found.tsx`)
   ويعرض رسالة `Error` نفسها (في `global-error-content`). لا `PageShell` ولا رأس ولا زرّ دعم: كلها تحتاج
   مزوّدًا أو رسائل غير هذه.

   اللغة من المسار في المتصفح (`/en` إنجليزية، وما سواه العربية)؛ ولا طلب هنا نقرأ منه، فالخادم يرسم العربية
   وتُصحَّح بعد التركيب. الروابط `<a>` عاديّة لا `Link`: بعد عطلٍ كهذا يفيد تحميلٌ كامل للصفحة. */

const Content = dynamic(() => import("./global-error-content"));

const subscribe = () => () => {};
const clientLocale = () => (window.location.pathname === "/en" || window.location.pathname.startsWith("/en/") ? "en" : "ar");

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale = useSyncExternalStore(subscribe, clientLocale, () => "ar" as const);
  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className={`${ibmPlexSansArabic.variable} ${elMessiri.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ground font-sans">
        <Content locale={locale} error={error} reset={reset} />
      </body>
    </html>
  );
}
