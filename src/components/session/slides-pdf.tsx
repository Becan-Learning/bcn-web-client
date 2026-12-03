"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Document, Page, pdfjs } from "react-pdf";
import { Dialog } from "radix-ui";
import { ArrowBack, ArrowForward, ExpandIcon, ShrinkIcon } from "@/components/becan/icons";
import {
  DEFAULT_SLIDE_RATIO,
  centerDelta,
  currentSlide,
  isWithin,
  slideMark,
  slideRatio,
  type ExplainTarget,
  type PickedSlide,
  type SlideMark,
} from "@/lib/session/slides";
import { SlidesMessage } from "./slides-pane";

/* لوح السلايدات — ملف المصدر الحقيقي (PDF) عبر react-pdf. يُحمَّل كسولًا من `slides-pane.tsx` فلا يدخل pdf.js حزمة الشاشة.

   كومة بطاقات كتصميم الجلسة: رأسية على الديسكتوب وأفقية على الجوال.
   السلايد المفتوح يتبع صفحة الشرح (`snapshot().slide.page` من النواة)، واختيار الطالب يغلب
   التتبّع حتى تنتقل النواة إلى صفحة أخرى. صفحة الشرح وحدها تحمل وسم
   «الآن»، وبقية البطاقات خافتة. والعامل يُحزَم محليًا من
   pdfjs-dist بنسخة react-pdf نفسها — لا CDN خارجي. */

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

/* عرض العنصر بمرجع نداء — React 19 يقبل دالّة تنظيف منه */
function useWidth() {
  const [width, setWidth] = useState(0);
  const ref = (el: HTMLElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  };
  return [ref, width] as const;
}

/* عرض العنصر وارتفاعه معًا — للسلايد المكبَّر الذي يتّسع في المحورين */
function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = (el: HTMLElement | null) => {
    if (!el) return;
    /* المرجع بدالة جديدة كل رسم فيُرصَد العنصر من جديد ويرجع المراقب بالقياس نفسه: بلا تخطٍّ للقياس المتساوي يدور الرسم بلا نهاية */
    const ro = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  };
  return [ref, size] as const;
}

const MARK_CLASS: Record<SlideMark, string> = {
  now: "border-[3px] border-warmth ring-4 ring-warmth/35",
  start: "border-[3px] border-warmth ring-4 ring-warmth/35",
  picked: "border-[3px] border-ink-2",
  other: "border border-line opacity-50 hover:opacity-100 focus-within:opacity-100",
};

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** «اشرح السلايد»: هدف القفز لصفحة (أول موضوع يشرحها)، أو null فلا زرّ؛ والقفز نفسه كقفز الفهرس. */
export type SlidesExplain = {
  targetFor: (page: number) => ExplainTarget | null;
  onExplain: (target: ExplainTarget) => void;
};

export function SlidesPdf({
  url,
  tutorPage: agentPage,
  explain,
}: {
  /** ملف المصدر؛ ملفٌ آخر يُرسم بلوح جديد (`key`) فلا يرث اختيار الطالب ولا عدد الصفحات */
  url: string;
  /** الصفحة التي يشرحها الدرس الآن */
  tutorPage: number | null;
  explain?: SlidesExplain;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [numPages, setNumPages] = useState(0);
  const [picked, setPicked] = useState<PickedSlide | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  /* السلايدات التي اقتربت من المرأى مرة — تُرسم وتبقى مرسومة */
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set());
  const [cardRef, cardWidth] = useWidth();
  const [zoomRef, zoomBox] = useSize();
  /* نسبة البطاقات من أول صفحة في الملف، و4:3 إلى أن تُقرأ — فلا يُقصّ السلايد */
  const [docRatio, setDocRatio] = useState(DEFAULT_SLIDE_RATIO);
  /* نسبة السلايد المكبَّر نفسها إن اختلفت عن الأولى */
  const [zoomRatio, setZoomRatio] = useState<number | null>(null);
  const ratio = zoomRatio ?? docRatio;
  /* السلايد المكبَّر يتّسع كاملًا بلا تمرير: أصغر العرضين، عرض الحاوية
     أو ما يسمح به ارتفاعها — ناقص حدّ الإطار (2px من كل جهة) */
  const zoomWidth = Math.max(
    0,
    Math.floor(Math.min(zoomBox.width - 4, (zoomBox.height - 4) * ratio)),
  );
  const listRef = useRef<HTMLOListElement>(null);

  const clamp = (p: number) => (numPages > 0 ? Math.min(Math.max(p, 1), numPages) : p);
  const current = currentSlide({ picked, agentPage, numPages });
  const { page, pickedActive } = current;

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

  /* رسم كسول بلا سقف: كل بطاقة تُرسم حين تقترب من المرأى (بهامش 600px
     في المحورين — رأسيًا على الديسكتوب وأفقيًا على الجوال)، ولا تُفكّ
     بعدها فلا يُعاد رسمها عند الرجوع. الحالة تُضبط داخل ردّ المراقب
     لا في جسم التأثير (react-hooks/set-state-in-effect). */
  useEffect(() => {
    const root = listRef.current;
    if (!root || numPages === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const fresh = entries
          .filter((e) => e.isIntersecting)
          .map((e) => Number((e.target as HTMLElement).dataset.page));
        if (fresh.length === 0) return;
        setSeen((prev) => {
          if (fresh.every((p) => prev.has(p))) return prev;
          const next = new Set(prev);
          fresh.forEach((p) => next.add(p));
          return next;
        });
      },
      { root, rootMargin: "600px" },
    );

    root.querySelectorAll("li[data-page]").forEach((li) => io.observe(li));
    return () => io.disconnect();
  }, [numPages]);

  /* ————— التكبير ————— */
  const go = (p: number) => setZoom(clamp(p));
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
  /* في التكبير: السلايد المعروض اختيار الطالب (يصير اختياره عند الإغلاق) إلا سلايد المعلّم نفسه */
  const zoomTarget =
    zoom !== null && zoom !== current.tutorPage ? (explain?.targetFor(zoom) ?? null) : null;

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
      className="flex min-h-0 flex-1 flex-col"
    >
      <ol
        ref={listRef}
        aria-label={t("slides")}
        className="no-scrollbar flex min-h-0 flex-1 gap-3 overflow-x-auto px-1.5 py-1 md:flex-col md:overflow-x-hidden md:overflow-y-auto"
      >
        {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => {
          const mark = slideMark(p, current);
          const target = mark === "picked" ? (explain?.targetFor(p) ?? null) : null;
          const drawn = seen.has(p) || Math.abs(p - page) <= 1;
          return (
            <li key={p} data-page={p} className="w-[85%] shrink-0 md:w-auto">
              {/* الإطار الجوزيّ يشير إلى سلايد المعلّم — حدّ لا يحمل نصًا؛
                  واختيار الطالب إطار محايد، وغيرهما خافتة حتى يُمرَّر عليها */}
              <div
                className={`relative overflow-hidden rounded-lg bg-panel transition-[opacity,border-color] motion-reduce:transition-none ${MARK_CLASS[mark]}`}
              >
                {/* سطر رفيع فوق الصفحة: وسم «الآن» في البداية، ورقم الصفحة وزرّ التكبير في النهاية — لا شيء فوق محتوى السلايد */}
                <div className="flex min-h-8 items-center gap-2 ps-2.5">
                  {mark === "now" ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <span aria-hidden className="h-1.5 w-1.5 rounded-pill bg-live" />
                      {t("Slides.now")}
                    </span>
                  ) : null}
                  {/* على سلايد اختاره الطالب وحده، وفي السطر الرفيع لا فوق المحتوى */}
                  {mark === "picked" && target ? (
                    <ExplainButton target={target} onClick={() => explainFromCard(p, target)} />
                  ) : null}
                  <span aria-hidden="true" className="ms-auto text-xs font-semibold text-ink-2">{number(p)}</span>
                  <button
                    type="button"
                    onClick={() => setZoom(p)}
                    aria-label={t("Slides.enlargeSlide", { number: number(p) })}
                    title={t("Slides.enlarge")}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-surface hover:text-ink pointer-fine:h-8 pointer-fine:w-8"
                  >
                    <ExpandIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPicked({ page: p, agentPage })}
                  data-slide-card=""
                  aria-current={mark === "now" || mark === "start" ? "true" : undefined}
                  aria-label={t("Slides.slide", { number: number(p) })}
                  /* الحاوية تقصّ ما خارجها، فالحلقة ترتسم داخل الزرّ */
                  className="block w-full focus-visible:outline-offset-[-3px]"
                >
                  {/* نسبة الملف نفسها على الفارغة أيضًا: للبطاقة حجمها الحقيقي
                      قبل الرسم فيرصدها المراقب في موضعها، ولا يُقصّ السلايد */}
                  <span
                    ref={p === page ? cardRef : undefined}
                    dir="ltr"
                    style={{ aspectRatio: docRatio }}
                    className="block w-full overflow-hidden"
                  >
                    {drawn && cardWidth > 0 ? (
                      <Page
                        pageNumber={p}
                        width={cardWidth}
                        renderTextLayer={false}
                        renderAnnotationLayer={false}
                        loading={null}
                      />
                    ) : null}
                  </span>
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      <Dialog.Root
        open={zoom !== null}
        onOpenChange={(o) => {
          if (!o) closeZoom();
        }}
      >
        <Dialog.Portal>
          <div data-theme="dark" data-surface="session" className="text-ink">
            <Dialog.Content
              aria-describedby={undefined}
              /* الأسهم تتبع لغة الواجهة، لا لغة الشرح داخل السبورة. */
              onKeyDown={(e) => {
                if (zoom === null) return;
                const target =
                  e.key === (locale === "ar" ? "ArrowLeft" : "ArrowRight")
                    ? zoom + 1
                    : e.key === (locale === "ar" ? "ArrowRight" : "ArrowLeft")
                      ? zoom - 1
                      : e.key === "Home"
                        ? 1
                        : e.key === "End"
                          ? numPages
                          : null;
                if (target === null) return;
                e.preventDefault();
                go(target);
              }}
              className="fixed inset-0 z-50 flex flex-col bg-ground/90 p-4 backdrop-blur-sm"
            >
              {/* العدّاد المرئي واحد — تحت السلايد قرب الإبهام؛ العنوان للقارئ الصوتي */}
              <div className="mx-auto flex w-full max-w-5xl items-center justify-end gap-3 pb-2">
                {zoomTarget ? (
                  <span className="me-auto">
                    <ExplainButton
                      target={zoomTarget}
                      onClick={() => {
                        setZoom(null);
                        explain?.onExplain(zoomTarget);
                      }}
                    />
                  </span>
                ) : null}
                <Dialog.Title className="sr-only">
                  {t("Slides.slideOf", { number: number(zoom ?? 1), total: number(numPages) })}
                </Dialog.Title>
                <Dialog.Close
                  aria-label={t("Slides.closeZoom")}
                  className="flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-surface hover:text-ink pointer-fine:md:h-8 pointer-fine:md:w-8"
                >
                  <ShrinkIcon className="h-4 w-4" />
                </Dialog.Close>
              </div>

              <div
                ref={zoomRef}
                dir="ltr"
                className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center overflow-hidden"
              >
                {zoom !== null && zoomWidth > 0 ? (
                  <span className="block overflow-hidden rounded-xl border-2 border-warmth bg-panel">
                    <Page
                      pageNumber={zoom}
                      width={zoomWidth}
                      renderTextLayer={false}
                      renderAnnotationLayer={false}
                      loading={null}
                      onLoadSuccess={(pg) => {
                        if (pg.originalWidth > 0 && pg.originalHeight > 0) {
                          setZoomRatio(slideRatio(pg.originalWidth, pg.originalHeight));
                        }
                      }}
                    />
                  </span>
                ) : null}
              </div>

              {/* التنقّل تحت السلايد — في متناول الإبهام (نمط 10).
                  السابقة في بداية السطر والتالية في نهايته. */}
              {zoom !== null ? (
                <div className="mx-auto flex w-full max-w-5xl items-center justify-center gap-4 pt-3">
                  <ZoomNav
                    label={t("Slides.previous")}
                    disabled={zoom <= 1}
                    onClick={() => go(zoom - 1)}
                  >
                    <ArrowBack className="h-5 w-5" />
                  </ZoomNav>
                  <p aria-live="polite" className="min-w-20 text-center text-sm font-semibold text-ink">
                    {t("Slides.pageOf", { number: number(zoom), total: number(numPages) })}
                  </p>
                  <ZoomNav
                    label={t("Slides.next")}
                    disabled={zoom >= numPages}
                    onClick={() => go(zoom + 1)}
                  >
                    <ArrowForward className="h-5 w-5" />
                  </ZoomNav>
                </div>
              ) : null}
            </Dialog.Content>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
    </Document>
  );
}

/* زرّ بنمط معكوس (حبر على الأرضية) لا كهرماني: الكهرماني للفعل الرئيسي الواحد في الشاشة. الاسم والتلميح يحملان الموضوع
   الذي يبدأ منه القفز. منطقة اللمس 44px والكبسولة المرئية أقصر منها. */
function ExplainButton({ target, onClick }: { target: ExplainTarget; onClick: () => void }) {
  const t = useTranslations("Session");
  const name = t("Slides.explainFrom", { topic: target.title });
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      title={name}
      className="group flex h-11 shrink-0 items-center rounded-pill pointer-fine:h-8"
    >
      <span className="rounded-pill bg-ink px-3 py-1 text-xs font-semibold text-ground transition-colors group-hover:bg-ink-2">
        {t("Slides.explain")}
      </span>
    </button>
  );
}

function ZoomNav({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      aria-label={label}
      title={label}
      aria-disabled={disabled ? true : undefined}
      className={`flex h-11 w-11 items-center justify-center rounded-pill border border-line transition-colors ${
        disabled ? "text-ink-2 opacity-45" : "bg-surface text-ink hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}
