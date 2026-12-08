"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { focusAskOrPause } from "./use-session-panels";

/* لوح السلايدات — ملف المصدر الحقيقي (PDF) عبر react-pdf. يُحمَّل كسولًا من `slides-pane.tsx` فلا يدخل pdf.js حزمة الشاشة.

   ثلاثة أشكال (`SlidesLayout`) لمنطق واحد: أيّ سلايد يُعرض، وأيها يُرسم، والتكبير.
   السلايد المفتوح يتبع صفحة الشرح (`snapshot().slide.page` من النواة)، واختيار الطالب يغلب
   التتبّع حتى تنتقل النواة إلى صفحة أخرى. صفحة الشرح وحدها تحمل وسم
   «الآن»، وبقية البطاقات خافتة. والعامل يُحزَم محليًا من
   pdfjs-dist بنسخة react-pdf نفسها — لا CDN خارجي. */

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

/* عرض العنصر وارتفاعه بمرجع نداء — React 19 يقبل دالّة تنظيف منه. المرجع ثابت الهوية (`useCallback`): مرجعٌ جديد في كل رسم يفكّ
   المراقب ويعيد إنشاءه مع كل لقطة تعيد رسم اللوح */
function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** مرجع نداء لكل بطاقة: يُرسم السلايد حين تقترب بطاقته من المرأى (بهامش 600px في المحورين) ولا يُفكّ بعدها فلا يُعاد رسمه عند
    الرجوع. كل بطاقة تُرصد حين تُركَّب، فتُرصد بطاقات تأتي بعد قياس متأخر (شريط `wide` لا يُرسم قبل أن يُعرف عرضه) أو بعد تبدّل
    الشكل. المراقب واحد لكل قائمة (جذره القائمة نفسها، أبو البطاقة)، ويُعاد إنشاؤه إن تبدّلت القائمة. */
function useSeenPages() {
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set());
  const observer = useRef<{ root: Element; io: IntersectionObserver } | null>(null);
  const observe = useCallback((item: HTMLElement | null) => {
    const root = item?.parentElement;
    if (!item || !root) return;
    if (observer.current?.root !== root) {
      observer.current?.io.disconnect();
      const io = new IntersectionObserver(
        (entries) => {
          const fresh = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.page));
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
      observer.current = { root, io };
    }
    const { io } = observer.current;
    io.observe(item);
    return () => io.unobserve(item);
  }, []);
  useEffect(() => () => observer.current?.io.disconnect(), []);
  return [seen, observe] as const;
}

/** مرجع البطاقة الذي يرصدها للرسم الكسول */
type ObserveItem = (item: HTMLElement | null) => (() => void) | undefined;

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** شكل اللوح: `wide` السلايد الجاري كبيرًا وتحته مصغّرات الموضوع؛ `card` بطاقة صغيرة للسلايد الجاري حين تأخذ المحادثة العمود
    (وكلاهما على `wide`)؛ `strip` بطاقة `compact`: السلايد الجاري أولًا في شريط أفقي وبعده سلايدات الموضوع. التكبير والاختيار واحد
    في الثلاثة. */
export type SlidesLayout = "wide" | "card" | "strip";

/* كم صفحة تالية تُعرض في شريط المصغّرات حين لا يُعرف ما يشرحه الموضوع من الملف */
const NEXT_PAGES = 8;

/** «اشرح السلايد»: هدف القفز لصفحة (أول موضوع يشرحها)، أو null فلا زرّ؛ والقفز نفسه كقفز الفهرس. */
export type SlidesExplain = {
  targetFor: (page: number) => ExplainTarget | null;
  onExplain: (target: ExplainTarget) => void;
};

export function SlidesPdf({
  url,
  tutorPage: agentPage,
  explain,
  layout,
  pages: topicPages,
  onShowAll,
}: {
  /** ملف المصدر؛ ملفٌ آخر يُرسم بلوح جديد (`key`) فلا يرث اختيار الطالب ولا عدد الصفحات */
  url: string;
  /** الصفحة التي يشرحها الدرس الآن */
  tutorPage: number | null;
  explain?: SlidesExplain;
  layout: SlidesLayout;
  /** صفحات الملف التي يشرحها الموضوع الجاري: مصغّرات `wide` و`strip` */
  pages: readonly number[];
  /** «كل السلايدات» في `card` */
  onShowAll: () => void;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [numPages, setNumPages] = useState(0);
  const [picked, setPicked] = useState<PickedSlide | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  /* السلايدات التي اقتربت من المرأى مرة — تُرسم وتبقى مرسومة */
  const [seen, observeItem] = useSeenPages();
  const [zoomRef, zoomBox] = useSize();
  /* `wide`: مقاس العمود كله (السلايد الكبير يأخذ ما يبقى فيه في المحورين) ومقاس شريط المصغّرات */
  const [bigRef, bigBox] = useSize();
  const [stripRef, stripBox] = useSize();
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
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const clamp = (p: number) => (numPages > 0 ? Math.min(Math.max(p, 1), numPages) : p);
  const current = currentSlide({ picked, agentPage, numPages });
  const { page, pickedActive } = current;

  /* مصغّرات `wide`: صفحات الموضوع الجاري (ومعها صفحة المعلّم إن اختار الطالب غيرها) عدا الكبيرة؛ وإن لم يبقَ منها شيء فالصفحات
     التالية للكبيرة */
  const inRange = (p: number) => p >= 1 && (numPages === 0 || p <= numPages);
  const ofTopic = topicPages.filter(inRange);
  const withTutor = ofTopic.length > 0 && current.tutorPage !== null ? [...ofTopic, current.tutorPage] : ofTopic;
  const fromTopic = [...new Set(withTutor)].filter((p) => p !== page);
  const strip =
    fromTopic.length > 0
      ? fromTopic
      : Array.from({ length: NEXT_PAGES }, (_, i) => page + 1 + i).filter((p) => numPages > 0 && p <= numPages);
  const stripLabel = fromTopic.length > 0 ? t("Slides.inTopic") : t("Slides.upNext");
  /* موضع السلايد المعروض بين سلايدات الموضوع («2 من 4 في هذا الموضوع»)؛ null إن لم يكن منها */
  const topicIndex = ofTopic.indexOf(page);
  const inTopic = topicIndex >= 0 ? { number: topicIndex + 1, total: ofTopic.length } : null;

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
      className={layout === "card" ? "flex flex-col" : "flex min-h-0 flex-1 flex-col"}
    >
      {layout === "wide" ? (
        <WideSlides
          page={page}
          mark={slideMark(page, current)}
          ratio={docRatio}
          bigRef={bigRef}
          bigBox={bigBox}
          strip={strip}
          stripLabel={stripLabel}
          stripRef={stripRef}
          stripBox={stripBox}
          listRef={listRef}
          seen={seen}
          observeItem={observeItem}
          target={slideMark(page, current) === "picked" ? (explain?.targetFor(page) ?? null) : null}
          targetFor={(p) => explain?.targetFor(p) ?? null}
          onExplain={(p, target) => explainFromCard(p, target)}
          onPick={(p) => setPicked({ page: p, agentPage })}
          onZoom={(p) => setZoom(p)}
        />
      ) : layout === "card" ? (
        <CardSlide page={page} now={slideMark(page, current) === "now"} ratio={docRatio} onZoom={() => setZoom(page)} onShowAll={onShowAll} />
      ) : (
        <StripSlides
          page={page}
          mark={slideMark(page, current)}
          ratio={docRatio}
          strip={strip}
          inTopic={inTopic}
          listRef={listRef}
          seen={seen}
          observeItem={observeItem}
          targetFor={(p) => explain?.targetFor(p) ?? null}
          onExplain={(p, target) => explainFromCard(p, target)}
          onZoom={(p) => setZoom(p)}
        />
      )}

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
              /* السلايدات زالت والتكبير مفتوح (قُلب الجهاز إلى السبورة بملء الشاشة): البطاقة التي يعود إليها التركيز زالت معها */
              onCloseAutoFocus={(e) => {
                if (mounted.current) return;
                e.preventDefault();
                focusAskOrPause();
              }}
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

/* ما حول مصغّرات `strip` في ارتفاع البطاقة: حشوها (8 + 10)، وسطر رأسها (44) وفجوته (6)، وسطر تحت المصغّر (44) وفجوته (4) */
const STRIP_CHROME = 116;
/* مصغّر أصغر من هذا لا يُقرأ منه شيء: البطاقة رأسها وحده (والتكبير فيه) */
const STRIP_MIN_THUMB = 72;

/** `strip` (الجوال): بطاقة برأسها («الآن · السلايد 12»، وموضعه بين سلايدات الموضوع، والتكبير)، وتحته شريط أفقي يلتقط كل مصغّر:
    السلايد المعروض أولًا بإطار أخضر حين يشرحه المعلّم، ثم سلايدات الموضوع (أو التالية) وكلٌّ منها بـ«اشرح السلايد». المصغّر بأكبر
    ما يتّسع له الارتفاع المتاح (يُقاس) ولا يزيد على نحو نصف العرض، فيطلّ ما بعده. النقر على مصغّر يكبّره (لا يُقرأ صغيرًا على
    الهاتف)، وإغلاق التكبير يتركه المعروض. */
function StripSlides({
  page,
  mark,
  ratio,
  strip,
  inTopic,
  listRef,
  seen,
  observeItem,
  targetFor,
  onExplain,
  onZoom,
}: {
  page: number;
  mark: SlideMark;
  ratio: number;
  strip: number[];
  inTopic: { number: number; total: number } | null;
  listRef: React.RefObject<HTMLOListElement | null>;
  seen: ReadonlySet<number>;
  observeItem: ObserveItem;
  targetFor: (page: number) => ExplainTarget | null;
  onExplain: (page: number, target: ExplainTarget) => void;
  onZoom: (page: number) => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [boxRef, box] = useSize();
  /* عرض البطاقة ناقص حشوها (2 × 14) */
  const fit = Math.floor(Math.min((box.width - 28) * 0.56, (box.height - STRIP_CHROME) * ratio));
  const thumb = fit >= STRIP_MIN_THUMB ? fit : 0;
  const pages = [page, ...strip];
  const now = mark === "now";
  return (
    <div ref={boxRef} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 rounded-lg bg-panel pb-2.5 pt-2">
        <div className="flex min-h-11 items-center gap-2 pe-1.5 ps-3.5 text-[0.8125rem]">
          {now ? <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-pill bg-live motion-safe:animate-speak" /> : null}
          <span className="shrink-0 font-semibold text-ink">
            {now ? `${t("Slides.now")} · ` : ""}
            {t("Slides.slide", { number: number(page) })}
          </span>
          {inTopic ? (
            <span className="min-w-0 truncate text-xs text-ink-2">
              {t("Slides.ofTopic", { number: number(inTopic.number), total: number(inTopic.total) })}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => onZoom(page)}
            aria-label={t("Slides.enlargeSlide", { number: number(page) })}
            title={t("Slides.enlarge")}
            className="ms-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface"
          >
            <ExpandIcon className="h-[18px] w-[18px]" />
          </button>
        </div>
        <ol
          ref={listRef}
          aria-label={t("slides")}
          className={`no-scrollbar flex snap-x snap-mandatory scroll-px-3.5 gap-2.5 overflow-x-auto px-3.5 ${thumb > 0 ? "" : "hidden"}`}
        >
          {pages.map((p, i) => {
            const first = i === 0;
            /* «اشرح السلايد» على كل مصغّر غير المعروض، وعلى المعروض حين اختاره الطالب (ليس ما يشرحه المعلّم) */
            const explainTo = first && mark !== "picked" ? null : targetFor(p);
            const frame = first ? (now ? "border-2 border-live" : "border-2 border-ink-2") : "border border-line";
            return (
              <Thumb
                key={p}
                page={p}
                width={thumb}
                ratio={ratio}
                drawn={thumb > 0 && (seen.has(p) || i < 2)}
                observe={observeItem}
                frame={`rounded-md focus-visible:outline-offset-[-3px] ${frame}`}
                border={first ? 4 : 2}
                label={t("Slides.enlargeSlide", { number: number(p) })}
                current={first && now}
                onClick={() => onZoom(p)}
                explain={explainTo ? { target: explainTo, onClick: () => onExplain(p, explainTo) } : null}
                className="snap-start"
              />
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** `wide`: السلايد الجاري كبيرًا بنسبة الملف (يتّسع في المكان كله بلا قصّ) بسطر فوقه لا فوق محتواه (وسم «الآن» أو رقم
    السلايد المختار و«اشرح السلايد»، و«تكبير»)، وتحته شريط مصغّرات أفقي: اختيار مصغّر يجعله الكبير حتى ينتقل المعلّم. */
function WideSlides({
  page,
  mark,
  ratio,
  bigRef,
  bigBox,
  strip,
  stripLabel,
  stripRef,
  stripBox,
  listRef,
  seen,
  observeItem,
  target,
  targetFor,
  onExplain,
  onPick,
  onZoom,
}: {
  page: number;
  mark: SlideMark;
  ratio: number;
  bigRef: (el: HTMLElement | null) => (() => void) | undefined;
  bigBox: { width: number; height: number };
  strip: number[];
  stripLabel: string;
  stripRef: (el: HTMLElement | null) => (() => void) | undefined;
  stripBox: { width: number; height: number };
  listRef: React.RefObject<HTMLOListElement | null>;
  seen: ReadonlySet<number>;
  observeItem: ObserveItem;
  target: ExplainTarget | null;
  targetFor: (page: number) => ExplainTarget | null;
  onExplain: (page: number, target: ExplainTarget) => void;
  onPick: (page: number) => void;
  onZoom: (page: number) => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  /* السلايد الكبير أكبر ما يتّسع له العمود بعد سطره (44px وفجوة 8px) والشريط (وفجوة 12px)، فيلتصق الشريط تحته ويبقى ما زاد
     أسفل العمود. الإطار 2px من كل جهة */
  const below = 44 + 8 + (strip.length > 0 ? stripBox.height + 12 : 0);
  const bigWidth = Math.max(0, Math.floor(Math.min(bigBox.width, (bigBox.height - below) * ratio)) - 4);
  /* ثلاث مصغّرات في عرض الشريط، والفجوة بينها 10px */
  const thumb = Math.max(0, Math.floor((bigBox.width - 20) / 3));
  const frame = mark === "now" ? "border-live" : mark === "picked" ? "border-ink-2" : "border-line";
  return (
    <div ref={bigRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <figure className="m-0 flex shrink-0 flex-col gap-2">
        <figcaption className="flex min-h-11 shrink-0 items-center gap-2 text-sm text-ink">
          {mark === "now" ? (
            <>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-pill bg-live" />
              <strong className="font-semibold">{t("Slides.now")}</strong>
              <span className="text-ink-2">· {t("Slides.slide", { number: number(page) })}</span>
            </>
          ) : (
            <span className="font-semibold">{t("Slides.slide", { number: number(page) })}</span>
          )}
          {target ? <ExplainButton target={target} onClick={() => onExplain(page, target)} /> : null}
          <button
            type="button"
            onClick={() => onZoom(page)}
            aria-label={t("Slides.enlargeSlide", { number: number(page) })}
            className="group ms-auto flex h-11 shrink-0 items-center"
          >
            <span className="inline-flex h-9 items-center gap-1.5 rounded-pill border border-line px-3 text-[0.8125rem] text-ink transition-colors group-hover:bg-surface">
              <ExpandIcon className="h-3.5 w-3.5" />
              {t("Slides.enlarge")}
            </span>
          </button>
        </figcaption>
        <div className="flex justify-center">
          {bigWidth > 0 ? (
            <span dir="ltr" className={`block overflow-hidden rounded-md border-2 bg-panel ${frame}`}>
              <span style={{ aspectRatio: ratio, width: bigWidth }} className="block">
                <Page pageNumber={page} width={bigWidth} renderTextLayer={false} renderAnnotationLayer={false} loading={null} />
              </span>
            </span>
          ) : null}
        </div>
      </figure>

      {strip.length > 0 ? (
        <div ref={stripRef} className="flex shrink-0 flex-col gap-2">
          <h3 className="text-xs font-semibold text-ink-2">{stripLabel}</h3>
          <div>
            <ol ref={listRef} aria-label={stripLabel} className="no-scrollbar flex gap-2.5 overflow-x-auto">
              {thumb > 0
                ? strip.map((p, i) => {
                    const explainTo = targetFor(p);
                    return (
                      <Thumb
                        key={p}
                        page={p}
                        width={thumb}
                        ratio={ratio}
                        drawn={seen.has(p) || i < 3}
                        observe={observeItem}
                        frame="rounded-sm border border-line transition-colors hover:border-ink-2"
                        border={2}
                        label={t("Slides.slide", { number: number(p) })}
                        current={false}
                        onClick={() => onPick(p)}
                        explain={explainTo ? { target: explainTo, onClick: () => onExplain(p, explainTo) } : null}
                        className="[&>div]:pointer-fine:min-h-8"
                      />
                    );
                  })
                : null}
            </ol>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** `card`: السلايد الجاري مصغّرًا (يُكبَّر بالنقر)، ورقمه، و«كل السلايدات» تعيد اللوح فوق المحادثة. في عمود ضيّق (`wide` على
    شاشة 1024) ينزل الزرّ سطرًا تحتها كي لا ينضغط النصّ كلمةً في كل سطر. */
function CardSlide({
  page,
  now,
  ratio,
  onZoom,
  onShowAll,
}: {
  page: number;
  now: boolean;
  ratio: number;
  onZoom: () => void;
  onShowAll: () => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  return (
    <div className="flex flex-wrap items-center gap-3.5">
      <button
        type="button"
        onClick={onZoom}
        aria-label={t("Slides.enlargeSlide", { number: number(page) })}
        className={`block w-[8.5rem] shrink-0 overflow-hidden rounded-sm border-2 bg-panel ${now ? "border-live" : "border-line"}`}
      >
        <span dir="ltr" style={{ aspectRatio: ratio }} className="block w-full overflow-hidden">
          <Page pageNumber={page} width={132} renderTextLayer={false} renderAnnotationLayer={false} loading={null} />
        </span>
      </button>
      <div className="flex min-w-[9rem] flex-1 flex-col gap-0.5 leading-snug">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
          {now ? <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-pill bg-live" /> : null}
          {now ? `${t("Slides.now")} · ` : ""}
          {t("Slides.slide", { number: number(page) })}
        </span>
        <span className="text-sm text-ink-2">{t("Slides.compactHint")}</span>
      </div>
      <button
        type="button"
        onClick={onShowAll}
        className="inline-flex h-11 shrink-0 items-center rounded-pill border border-line px-3.5 text-sm font-medium text-ink transition-colors hover:bg-surface"
      >
        {t("Slides.showAll")}
      </button>
    </div>
  );
}

/** مصغّر في شريط (`wide` و`strip`): السلايد بعرض المصغّر ونسبة الملف (يُرسم حين يقترب من المرأى)، وتحته رقمه و«اشرح السلايد»
    حين يقود إلى موضوع آخر. النقر يختاره (`wide`) أو يكبّره (`strip`). */
function Thumb({
  page,
  width,
  ratio,
  drawn,
  observe,
  frame,
  border,
  label,
  current,
  onClick,
  explain,
  className,
}: {
  page: number;
  width: number;
  ratio: number;
  drawn: boolean;
  observe: ObserveItem;
  /** إطار المصغّر وزواياه */
  frame: string;
  /** عرض الإطار من الجهتين بالبكسل: يُطرح من عرض الصفحة */
  border: number;
  label: string;
  current: boolean;
  onClick: () => void;
  explain: { target: ExplainTarget; onClick: () => void } | null;
  className: string;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  return (
    <li ref={observe} data-page={page} style={{ width }} className={`flex shrink-0 flex-col gap-1 ${className}`}>
      <button
        type="button"
        data-slide-card=""
        onClick={onClick}
        aria-current={current ? "true" : undefined}
        aria-label={label}
        className={`block overflow-hidden bg-panel ${frame}`}
      >
        <span dir="ltr" style={{ aspectRatio: ratio }} className="block w-full overflow-hidden">
          {drawn ? <Page pageNumber={page} width={width - border} renderTextLayer={false} renderAnnotationLayer={false} loading={null} /> : null}
        </span>
      </button>
      <div className="flex min-h-11 items-center justify-between gap-1.5">
        <span aria-hidden="true" className="text-xs text-ink-2">
          {t("Slides.slide", { number: format.number(page, { numberingSystem: "latn" }) })}
        </span>
        {explain ? <ExplainButton target={explain.target} onClick={explain.onClick} /> : null}
      </div>
    </li>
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
