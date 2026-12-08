"use client";

import dynamic from "next/dynamic";
import { useFormatter, useTranslations } from "next-intl";
import { PanelHideIcon } from "@/components/becan/icons";
import type { SlidePage } from "@/lib/session/slides";
import type { SlidesExplain, SlidesLayout } from "./slides-pdf";

/* السلايدات بجانب المسرح أو تحته: صفحة المصدر التي يشرحها الدرس الآن (`snapshot().slide`). العارض (pdf.js) ثقيل ولا يعمل
   على الخادم، فيُحمَّل كسولًا حين توجد صفحة تُعرض؛ وبلا مصدر للموضوع ولا لدرسه رسالة هادئة مكانه.

   على `compact` بطاقة بشريط أفقي (`strip`، في `slides-pdf.tsx`). على `wide` لوحٌ برأسه («السلايدات»، كم منها لهذا الموضوع، وزرّ
   الإخفاء) والسلايد الجاري كبيرًا وشريط مصغّرات تحته (`wide`)، أو بطاقة صغيرة حين تفتح المحادثة فوقه (`card`). العارض نفسه في
   المكان نفسه من الشجرة في كل شكل فلا يُعاد تحميل الملف ولا يضيع اختيار الطالب حين تُفتح المحادثة وتُغلق أو يتبدّل الترتيب. */

const SlidesPdf = dynamic(() => import("./slides-pdf").then((m) => m.SlidesPdf), {
  ssr: false,
  loading: LoadingSlides,
});

function LoadingSlides() {
  const t = useTranslations("Session");
  return <SlidesMessage text={t("loadingSlides")} />;
}

export function SlidesPane({
  slide,
  url,
  explain,
  layout,
  pages,
  onHide,
  onShowAll,
}: {
  slide: SlidePage | null;
  url: string | null;
  explain?: SlidesExplain;
  layout: SlidesLayout;
  /** صفحات الملف التي يشرحها الموضوع الجاري (`LessonTopic.slides`)؛ فارغة فالصفحات التالية للجاري */
  pages: readonly number[];
  /** زرّ الإخفاء في رأس اللوح (`wide`) */
  onHide: () => void;
  /** «كل السلايدات» في البطاقة الصغيرة (`card`) */
  onShowAll: () => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const count = pages.length;
  const wide = layout === "wide";
  /* الغلاف نفسه في كل شكل (البطاقة بشريطها على `compact` تسطح نفسها) فيبقى العارض في مكانه من الشجرة */
  return (
    <section
      aria-label={t("slides")}
      className={`flex min-h-0 flex-col ${
        layout === "strip" ? "flex-1" : `rounded-lg border border-line bg-panel ${wide ? "flex-1 gap-3.5 p-4" : "shrink-0 p-3"}`
      }`}
    >
      {wide ? (
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col leading-snug">
            <h2 className="text-base font-semibold text-ink">{t("slides")}</h2>
            <p className="truncate text-sm text-ink-2">
              {count > 0
                ? t("Slides.forTopic", { count, countLabel: format.number(count, { numberingSystem: "latn" }) })
                : t("Slides.fromChapter")}
            </p>
          </div>
          <button
            type="button"
            onClick={onHide}
            aria-label={t("Slides.hide")}
            title={t("Slides.hide")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface"
          >
            <PanelHideIcon className="h-5 w-5" />
          </button>
        </div>
      ) : null}
      {!slide || !url ? (
        <SlidesMessage text={t("Slides.none")} compact={layout === "strip"} />
      ) : (
        /* ملف آخر لوحٌ جديد: لا يرث عدد صفحات الملف السابق ولا اختيار الطالب فيه */
        <SlidesPdf key={url} url={url} tutorPage={slide.page} explain={explain} layout={layout} pages={pages} onShowAll={onShowAll} />
      )}
    </section>
  );
}

/** حالة لوح السلايدات قبل تحميل العارض، أو عند تعذّره، أو بلا مصدر. `compact`: بقدر نصّه لا يملأ مكان اللوح (الجوال) */
export function SlidesMessage({ text, compact = false }: { text: string; compact?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-line bg-panel p-4 text-center text-sm leading-base text-ink-2 ${compact ? "shrink-0" : "min-h-24 flex-1"}`}
    >
      {text}
    </div>
  );
}
