"use client";

import { Component, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { elMessiri, ibmPlexSansArabic } from "./fonts";
import "@/styles/globals.css";
import { directionOf } from "@/i18n/direction";

/* خطأ يسقط فيه التخطيط نفسه (`[locale]/layout`) فلا تبقى `error.tsx` ولا مزوّد اللغة ولا الرأس:
   هذا الملف يحلّ محلّ التخطيط الجذري، فيحمل `<html>` و`<body>` والخطوط والأنماط بنفسه (كما `not-found.tsx`)
   ويعرض رسالة `Error` نفسها (في `global-error-content`). لا `PageShell` ولا رأس ولا زرّ دعم: كلها تحتاج
   مزوّدًا أو رسائل غير هذه.

   اللغة من المسار في المتصفح (`/en` إنجليزية، وما سواه العربية)؛ ولا طلب هنا نقرأ منه، فالخادم يرسم العربية
   وتُصحَّح بعد التركيب. الروابط `<a>` عاديّة لا `Link`: بعد عطلٍ كهذا يفيد تحميلٌ كامل للصفحة.

   المتن يُحمَّل عند العطل وحده، وهذا التحميل نفسه قد يفشل (لا اتصال، أو نشرٌ غيّر أسماء القطع): فشله فيرمي من هنا فتظهر
   صفحة Next العارية أو جسمٌ فارغ. لذا `LastResort`: رسالة وزرّ إعادة تحميل يرسمهما هذا الملف بنفسه، أثناء التحميل وعند فشله
   (`ChunkBoundary`). نصّه ثابت بلغتين معًا (اللغة قد لا تُعرف) وهو الاستثناء الوحيد من «لا نصّ ثابت في المكوّنات»: لا رسائل
   يُعتمد عليها هنا بحكم موضعه، فيبقى أقلّ ما يُفهم. */

const Content = dynamic(() => import("./global-error-content"), { loading: () => <LastResort /> });

function LastResort() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col justify-center px-4 py-16 md:px-8 xl:px-10">
      <div className="max-w-measure">
        <h1 className="font-display text-3xl leading-tight font-bold text-ink">
          <span lang="ar" dir="rtl" className="block">تعذّر عرض الصفحة</span>
          <span lang="en" dir="ltr" className="mt-2 block">The page could not load</span>
        </h1>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-8 inline-flex h-14 w-full items-center justify-center gap-3 rounded-pill bg-pressable px-8 text-lg font-semibold text-on-pressable sm:w-fit"
        >
          <span lang="ar" dir="rtl">إعادة التحميل</span>
          <span aria-hidden="true">·</span>
          <span lang="en" dir="ltr">Reload</span>
        </button>
      </div>
    </main>
  );
}

/* فشل `import()` للمتن يُرمى أثناء الرسم فيلتقطه هذا الحدّ ويعرض `LastResort` مكانه. */
class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <LastResort /> : this.props.children;
  }
}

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
      dir={directionOf(locale)}
      className={`${ibmPlexSansArabic.variable} ${elMessiri.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ground font-sans">
        <ChunkBoundary>
          <Content locale={locale} error={error} reset={reset} />
        </ChunkBoundary>
      </body>
    </html>
  );
}
