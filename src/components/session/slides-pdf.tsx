"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Document, pdfjs } from "react-pdf";
import {
  DEFAULT_SLIDE_RATIO,
  centerDelta,
  currentSlide,
  isWithin,
  slideMark,
  slideRatio,
  slideStrip,
  type ExplainTarget,
  type PickedSlide,
} from "@/lib/session/slides";
import { CardSlide } from "./slides-card";
import { useSeenPages, useSize } from "./slides-observers";
import { SlidesMessage, type SlidesExplain, type SlidesShape } from "./slides-pane";
import { PanelSlides } from "./slides-panel";
import { StripSlides } from "./slides-strip";
import { SlidesZoom } from "./slides-zoom";

/* لوح السلايدات — ملف المصدر الحقيقي (PDF) عبر react-pdf. يُحمَّل كسولًا من `slides-pane.tsx` فلا يدخل pdf.js حزمة الشاشة، ولا
   ما يستورده من هنا (الأشكال والتكبير).

   ثلاثة أشكال (`SlidesShape`) لمنطق واحد هنا: أيّ سلايد يُعرض (`currentSlide`)، وشريط مصغّراته (`slideStrip`)، والاختيار،
   والتكبير، والرسم الكسول (`useSeenPages`). كل شكل في ملفه يرسم فقط: `panel` (`slides-panel.tsx`)، و`strip` (`slides-strip.tsx`)،
   و`card` (`slides-card.tsx`)، والتكبير (`slides-zoom.tsx`). الوثيقة (`Document`) هنا في مكانها في كل شكل، فتبدّل الشكل لا يعيد
   تحميل الملف ولا يُسقط اختيار الطالب.
   السلايد المفتوح يتبع صفحة الشرح (`snapshot().slide.page` من النواة)، واختيار الطالب يغلب
   التتبّع حتى تنتقل النواة إلى صفحة أخرى. صفحة الشرح وحدها تحمل وسم
   «الآن»، وبقية البطاقات خافتة. والعامل يُحزَم محليًا من
   pdfjs-dist بنسخة react-pdf نفسها — لا CDN خارجي. */

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SlidesPdf({
  url,
  tutorPage: agentPage,
  explain,
  shape,
  pages: topicPages,
  onShowAll,
}: {
  /** ملف المصدر؛ ملفٌ آخر يُرسم بلوح جديد (`key`) فلا يرث اختيار الطالب ولا عدد الصفحات */
  url: string;
  /** الصفحة التي يشرحها الدرس الآن */
  tutorPage: number | null;
  explain?: SlidesExplain;
  shape: SlidesShape;
  /** صفحات الملف التي يشرحها الموضوع الجاري: مصغّرات `panel` و`strip` */
  pages: readonly number[];
  /** «كل السلايدات» في `card` */
  onShowAll: () => void;
}) {
  const t = useTranslations("Session");
  const [numPages, setNumPages] = useState(0);
  const [picked, setPicked] = useState<PickedSlide | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  /* السلايدات التي اقتربت من المرأى مرة — تُرسم وتبقى مرسومة */
  const [seen, observeItem] = useSeenPages();
  /* `panel`: مقاس العمود كله (السلايد الكبير يأخذ ما يبقى فيه في المحورين) ومقاس شريط المصغّرات. هنا لا في الشكل: يبقيان حين
     يصير اللوح `card` ثم يعود، فيُرسم السلايد الكبير بمقاسه من أول إطار */
  const [bigRef, bigBox] = useSize();
  const [stripRef, stripBox] = useSize();
  /* نسبة البطاقات من أول صفحة في الملف، و4:3 إلى أن تُقرأ — فلا يُقصّ السلايد */
  const [docRatio, setDocRatio] = useState(DEFAULT_SLIDE_RATIO);
  /* نسبة السلايد المكبَّر نفسها إن اختلفت عن الأولى */
  const [zoomRatio, setZoomRatio] = useState<number | null>(null);
  const ratio = zoomRatio ?? docRatio;
  const listRef = useRef<HTMLOListElement>(null);

  const clamp = (p: number) => (numPages > 0 ? Math.min(Math.max(p, 1), numPages) : p);
  const current = currentSlide({ picked, agentPage, numPages });
  const { page, pickedActive } = current;
  const mark = slideMark(page, current);
  const strip = slideStrip({ current, topicPages, numPages });
  const stripLabel = strip.from === "topic" ? t("Slides.inTopic") : t("Slides.upNext");

  /* سلايد المعلّم يُوسَّط في العمود (رأسيًا على الديسكتوب وأفقيًا على الجوال)؛
     وسلايد اختاره الطالب لا يُحرَّك إن كان ظاهرًا كاملة. التمرير داخل القائمة
     وحدها (`scrollBy`) لا `scrollIntoView` فلا تتحرّك الحاويات فوقها.
     يُعاد عند تغيّر النسبة لأن أطوال البطاقات تتغيّر. */
  useEffect(() => {
    const list = listRef.current;
    const card = list?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    if (!list || !card) return;
    const c = list.getBoundingClientRect();
    const i = card.getBoundingClientRect();
    if (
      pickedActive &&
      isWithin(c.top, c.height, i.top, i.height) &&
      isWithin(c.left, c.width, i.left, i.width)
    ) {
      return;
    }
    list.scrollBy({
      top: centerDelta(c.top, c.height, i.top, i.height),
      left: centerDelta(c.left, c.width, i.left, i.width),
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  }, [page, pickedActive, numPages, ratio]);

  /* ————— التكبير ————— */
  /* الإغلاق يترك العمود على آخر سلايد رآه الطالب مكبَّرًا */
  const closeZoom = () => {
    if (zoom !== null) setPicked({ page: zoom, agentPage });
    setZoom(null);
  };
  /* «اشرح السلايد» على بطاقة: القفز، ثم يعود التركيز إلى البطاقة لأن الزرّ يزول حين يصير موضوعها هو الجاري */
  const explainFromCard = (p: number, target: ExplainTarget) => {
    listRef.current?.querySelector<HTMLElement>(`[data-page="${p}"] button[data-slide-card]`)?.focus();
    explain?.onExplain(target);
  };
  const targetFor = (p: number) => explain?.targetFor(p) ?? null;

  return (
    <Document
      file={url}
      onLoadSuccess={async (pdf) => {
        setNumPages(pdf.numPages);
        try {
          const viewport = (await pdf.getPage(1)).getViewport({ scale: 1 });
          setDocRatio(slideRatio(viewport.width, viewport.height));
        } catch {
          /* تبقى 4:3 */
        }
      }}
      loading={<SlidesMessage text={t("loadingSlides")} />}
      error={<SlidesMessage text={t("Slides.loadError")} />}
      className={shape === "card" ? "flex flex-col" : "flex min-h-0 flex-1 flex-col"}
    >
      {shape === "panel" ? (
        <PanelSlides
          page={page}
          mark={mark}
          ratio={docRatio}
          bigRef={bigRef}
          bigBox={bigBox}
          strip={strip.pages}
          stripLabel={stripLabel}
          stripRef={stripRef}
          stripBox={stripBox}
          listRef={listRef}
          seen={seen}
          observeItem={observeItem}
          target={mark === "picked" ? targetFor(page) : null}
          targetFor={targetFor}
          onExplain={explainFromCard}
          onPick={(p) => setPicked({ page: p, agentPage })}
          onZoom={setZoom}
        />
      ) : shape === "card" ? (
        <CardSlide page={page} now={mark === "now"} ratio={docRatio} onZoom={() => setZoom(page)} onShowAll={onShowAll} />
      ) : (
        <StripSlides
          page={page}
          mark={mark}
          ratio={docRatio}
          strip={strip.pages}
          inTopic={strip.inTopic}
          listRef={listRef}
          seen={seen}
          observeItem={observeItem}
          targetFor={targetFor}
          onExplain={explainFromCard}
          onZoom={setZoom}
        />
      )}

      <SlidesZoom
        zoom={zoom}
        numPages={numPages}
        ratio={ratio}
        /* في التكبير: السلايد المعروض اختيار الطالب (يصير اختياره عند الإغلاق) إلا سلايد المعلّم نفسه */
        target={zoom !== null && zoom !== current.tutorPage ? targetFor(zoom) : null}
        onRatio={setZoomRatio}
        onGo={(p) => setZoom(clamp(p))}
        onClose={closeZoom}
        onExplain={(target) => {
          setZoom(null);
          explain?.onExplain(target);
        }}
      />
    </Document>
  );
}
