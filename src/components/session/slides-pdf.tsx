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
import { useSeenPages } from "./use-seen-pages";
import { useSize } from "./use-size";
import { SlidesMessage, type SlidesExplain, type SlidesShape } from "./slides-pane";
import { PanelSlides } from "./slides-panel";
import { StripSlides } from "./slides-strip";
import { SlidesZoom } from "./slides-zoom";

/* The slides board — the real source file (PDF) through react-pdf. It is loaded lazily from `slides-pane.tsx` so pdf.js does not enter the screen's bundle, nor
   what it imports from here (the shapes and the enlarging).

   Three shapes (`SlidesShape`) share one logic here: which slide is shown (`currentSlide`), its thumbnail strip (`slideStrip`), selection,
   enlarging, and lazy drawing (`useSeenPages`). Each shape in its own file only draws: `panel` (`slides-panel.tsx`), `strip` (`slides-strip.tsx`),
   `card` (`slides-card.tsx`), and enlarging (`slides-zoom.tsx`). The document (`Document`) sits here in its place in every shape, so changing the shape does not reload
   the file or drop the student's selection.
   The open slide follows the explanation page (`snapshot().slide.page` from the core), and the student's selection overrides
   the tracking until the core moves to another page. Only the explanation page carries the
   "الآن" (Now) tag, and the other cards are dimmed. The worker is bundled locally from
   pdfjs-dist at react-pdf's own version — no external CDN. */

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
  /** The source file; another file is drawn with a new board (`key`) so it does not inherit the student's selection or the page count */
  url: string;
  /** The page the lesson is explaining now */
  tutorPage: number | null;
  explain?: SlidesExplain;
  shape: SlidesShape;
  /** The file pages the current topic explains: the `panel` and `strip` thumbnails */
  pages: readonly number[];
  /** "كل السلايدات" (All slides) in `card` */
  onShowAll: () => void;
}) {
  const t = useTranslations("Session");
  const [numPages, setNumPages] = useState(0);
  const [picked, setPicked] = useState<PickedSlide | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  /* Slides that have come near the viewport once — they are drawn and stay drawn */
  const [seen, observeItem] = useSeenPages();
  /* `panel`: the size of the whole column (the large slide takes what remains of it on both axes) and the size of the thumbnail strip. Here, not in the shape: they stay when
     the board becomes `card` and returns, so the large slide is drawn at its size from the first frame */
  const [bigRef, bigBox] = useSize();
  const [stripRef, stripBox] = useSize();
  /* The cards' aspect ratio from the first page in the file, and 4:3 until it is read — so the slide is not cropped */
  const [docRatio, setDocRatio] = useState(DEFAULT_SLIDE_RATIO);
  /* The enlarged slide's own ratio if it differs from the first */
  const [zoomRatio, setZoomRatio] = useState<number | null>(null);
  const ratio = zoomRatio ?? docRatio;
  const listRef = useRef<HTMLOListElement>(null);

  const clamp = (p: number) => (numPages > 0 ? Math.min(Math.max(p, 1), numPages) : p);
  const current = currentSlide({ picked, agentPage, numPages });
  const { page, pickedActive } = current;
  const mark = slideMark(page, current);
  const strip = slideStrip({ current, topicPages, numPages });
  const stripLabel = strip.from === "topic" ? t("Slides.inTopic") : t("Slides.upNext");

  /* The tutor's slide is centered in the column (vertically on desktop and horizontally on a phone);
     and a slide the student chose is not moved if it is fully visible. Scrolling is inside the list
     only (`scrollBy`), not `scrollIntoView`, so the containers above it do not move.
     It runs again when the ratio changes because the cards' lengths change. */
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

  /* ————— Enlarging ————— */
  /* Closing leaves the column on the last slide the student saw enlarged */
  const closeZoom = () => {
    if (zoom !== null) setPicked({ page: zoom, agentPage });
    setZoom(null);
  };
  /* "اشرح السلايد" (Explain the slide) on a card: the jump, then focus returns to the card because the button disappears once its topic becomes the current one */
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
          /* It stays 4:3 */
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
        /* In the enlarged view: the displayed slide is the student's choice (it becomes their selection on close) except for the tutor's own slide */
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
