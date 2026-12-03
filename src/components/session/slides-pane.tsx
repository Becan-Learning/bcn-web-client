"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import type { SlidePage } from "@/lib/session/slides";
import type { SlidesExplain } from "./slides-pdf";

/* عمود السلايدات بجانب المسرح: صفحة المصدر التي يشرحها الدرس الآن (`snapshot().slide`). العارض (pdf.js) ثقيل ولا يعمل
   على الخادم، فيُحمَّل كسولًا حين توجد صفحة تُعرض؛ وبلا مصدر للموضوع ولا لدرسه رسالة هادئة مكانه. */

const SlidesPdf = dynamic(() => import("./slides-pdf").then((m) => m.SlidesPdf), {
  ssr: false,
  loading: LoadingSlides,
});

function LoadingSlides() {
  const t = useTranslations("Session");
  return <SlidesMessage text={t("loadingSlides")} />;
}

export function SlidesPane({ slide, url, explain }: { slide: SlidePage | null; url: string | null; explain?: SlidesExplain }) {
  const t = useTranslations("Session");
  if (!slide || !url) return <SlidesMessage text={t("Slides.none")} />;
  /* ملف آخر لوحٌ جديد: لا يرث عدد صفحات الملف السابق ولا اختيار الطالب فيه */
  return <SlidesPdf key={url} url={url} tutorPage={slide.page} explain={explain} />;
}

/** حالة لوح السلايدات قبل تحميل العارض، أو عند تعذّره، أو بلا مصدر */
export function SlidesMessage({ text }: { text: string }) {
  return (
    <div className="flex min-h-24 flex-1 items-center justify-center rounded-lg border border-line bg-panel p-4 text-center text-sm leading-base text-ink-2">
      {text}
    </div>
  );
}
