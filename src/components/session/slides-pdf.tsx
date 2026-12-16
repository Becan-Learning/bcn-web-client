"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { motion } from "motion/react";
import { Document, Page, pdfjs } from "react-pdf";
import { Chevron } from "@/components/becan/icons";
import { DEFAULT_SLIDE_RATIO, clampPage, feedPages, slideMark, slideRatio, topicCount, type ExplainTarget } from "@/lib/session/slides";
import { FRAME_WIDTH, Thumb } from "./slide-thumb";
import { LargeSlideSheet, SheetHeader } from "./slides-sheet";
import { SlidesMessage, type SlidesExplain, type SlidesPlace, type SlidesView } from "./slides-pane";
import { SlidesZoom } from "./slides-zoom";
import { useFeedScroll } from "./use-feed-scroll";
import { useNearPages } from "./use-near-pages";
import { useSheetDrag } from "./use-sheet-drag";
import { useSize } from "./use-size";

/* The slides feed — the real source file (PDF) through react-pdf: every page in file order, one list everywhere. It is loaded lazily from `slides-pane.tsx` so pdf.js does not enter the screen's
   bundle, nor what it imports from here (the large view and the sheet).

   Where it is (`SlidesPlace`): `rail` a column beside the Stage, `strip` a line under it, and `bar` / `button` a closed sheet with what opens it, the current slide in it (a one-line bar on an upright
   phone with no room for the strip, and a button on a phone on its side). The document (`Document`) and the list stay in their place in the tree in all of them, so a rotation does not load the
   file again. The closed sheet stays laid out and hidden, so it opens at the place it was left.

   The slide the explanation is on (`snapshot().slide.page` from the core) carries the «الآن» (Now) mark and the topic's other slides a quieter one; the feed follows the first while Following is on
   (`useFeedScroll`). The worker is bundled locally from pdfjs-dist at react-pdf's own version — no external CDN. */

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

/* The line under a slide (28px) and its gap (4px) */
const CARD_LINE = 32;
/* The narrowest card: its line holds «Slide 12» and a button */
const CARD_MIN = 120;
/** The current slide's drawing in the `bar` and the `button` (pixels): as wide as this, and narrower for a file of tall pages, which would not fit the bar's height */
const THUMB = { width: 60, height: 45 };
const cardButton = (page: number) => `[data-page="${page}"] button[data-slide-card]`;

export function SlidesPdf({
  url,
  tutorPage,
  explain,
  place,
  large: largeIn,
  pages: topicPages,
  live,
  view,
  covered,
}: {
  /** The source file; another file is drawn with a new feed (`key`) */
  url: string;
  /** The page the lesson is explaining now */
  tutorPage: number | null;
  explain?: SlidesExplain;
  place: SlidesPlace;
  /** Where a slide opens large: over the whole screen, or in a sheet (a phone) */
  large: "screen" | "sheet";
  /** The file pages the current topic explains */
  pages: readonly number[];
  /** The explanation is being heard now */
  live: boolean;
  /** Following, the open sheet and the large slide: kept in the screen, outside the file */
  view: SlidesView;
  /** The slides have no place on the screen now, or something is over them */
  covered: boolean;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [numPages, setNumPages] = useState(0);
  /* The cards' aspect ratio from the first page in the file, and 4:3 until it is read — so the slide is not cropped */
  const [ratio, setRatio] = useState(DEFAULT_SLIDE_RATIO);
  const [near, observeItem] = useNearPages();
  const [boxRef, box] = useSize();

  const now = tutorPage === null ? null : clampPage(tutorPage, numPages);
  const strip = place === "strip";
  const sheet = place === "bar" || place === "button";
  const side = place === "button";
  const large = view.large === null ? null : clampPage(view.large, numPages);
  /* The feed's own sheet is open, with the feed or a large slide in it */
  const open = sheet && (view.open || large !== null);

  /* The strip gives a slide its height and the rest give it their width */
  const slideWidth = strip ? Math.max(0, Math.floor(Math.min((box.height - CARD_LINE - FRAME_WIDTH) * ratio + FRAME_WIDTH, box.width * 0.8))) : box.width;
  const width = strip && slideWidth > 0 ? Math.max(slideWidth, CARD_MIN) : slideWidth;

  const { setFollowing } = view;
  const stopFollowing = useCallback(() => setFollowing(false), [setFollowing]);
  const feed = useFeedScroll({
    now,
    topic: topicPages,
    following: view.following,
    onStudentScroll: stopFollowing,
    size: numPages > 0 && width > 0 ? `${place} ${width} ${box.height} ${ratio}` : "",
  });
  const { listRef: setList, list } = feed;
  const listRef = useCallback((element: HTMLOListElement | null) => {
    setList(element);
    return boxRef(element);
  }, [setList, boxRef]);

  /* ————— The sheet and the large slide: where focus goes ————— */
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  /* What takes focus once the change is on the page: until then it is under the sheet and takes none (`inert`). A card by its page, or what opened the sheet */
  const focusNext = useRef<number | "opener" | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next === "opener") opener.current?.focus();
    else if (next !== null) list?.querySelector<HTMLElement>(cardButton(next))?.focus({ preventScroll: true });
    else if (open && !wasOpen.current && large === null) panel.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open, large, list]);
  const closeSheet = () => {
    focusNext.current = sheet ? "opener" : large;
    view.setLarge(null);
    view.setOpen(false);
  };
  const backToFeed = () => {
    focusNext.current = large;
    view.setOpen(true);
    view.setLarge(null);
  };
  const drag = useSheetDrag(closeSheet);

  /* Not on the slide that is being explained: it needs no jump, in the feed or large */
  const targetFor = (page: number) => (page === now ? null : (explain?.targetFor(page) ?? null));
  /* «اشرح السلايد» (Explain the slide): the jump, with Following on again, so the feed goes with the explanation to where it jumps. Focus goes to the card, because the button disappears once
     its topic becomes the current one */
  const explainSlide = (page: number, target: ExplainTarget) => {
    if (sheet || view.large !== null) closeSheet();
    else list?.querySelector<HTMLElement>(cardButton(page))?.focus({ preventScroll: true });
    view.setFollowing(true);
    explain?.onExplain(target);
  };
  const follow = () => {
    view.setFollowing(true);
    feed.toNow();
  };

  const inTopic = topicCount(topicPages, numPages);
  const total = t("Slides.total", { count: numPages, countLabel: number(numPages) });
  const count = inTopic > 0 ? `${total} · ${t("Slides.topicCount", { count: number(inTopic) })}` : total;
  const heading = strip ? (
    <div className="flex min-w-0 flex-1 items-baseline gap-2">
      <h2 className="shrink-0 text-sm font-semibold text-ink">{t("slides")}</h2>
      <p className="min-w-0 truncate text-xs text-ink-2">{count}</p>
    </div>
  ) : (
    <div className="flex min-w-0 flex-1 flex-col leading-snug">
      <h2 className="text-base font-semibold text-ink">{t("slides")}</h2>
      <p className="truncate text-[0.8125rem] text-ink-2">{count}</p>
    </div>
  );
  const following = (
    <button
      type="button"
      onClick={follow}
      aria-pressed={view.following}
      title={t("Slides.followingHint")}
      className={`group flex h-11 shrink-0 items-center ${strip ? "-my-2" : ""}`}
    >
      <span
        className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 text-xs font-semibold leading-snug transition-colors ${
          view.following ? "border-ink-2 bg-surface text-ink" : "border-line text-ink-2 group-hover:text-ink"
        }`}
      >
        <span aria-hidden="true" className={`h-2 w-2 rounded-pill ${view.following ? "bg-ink" : "border border-ink-2"}`} />
        {t("Slides.following")}
      </span>
    </button>
  );

  const shown = !sheet || open;
  const thumbWidth = Math.min(THUMB.width, Math.round(THUMB.height * ratio));
  /* A large slide in its own sheet over the strip */
  const over = !sheet && largeIn === "sheet" && large !== null;
  return (
    <Document
      file={url}
      onLoadSuccess={async (pdf) => {
        setNumPages(pdf.numPages);
        try {
          const viewport = (await pdf.getPage(1)).getViewport({ scale: 1 });
          setRatio(slideRatio(viewport.width, viewport.height));
        } catch {
          /* It stays 4:3 */
        }
      }}
      loading={<SlidesMessage text={t("loadingSlides")} compact={place !== "rail"} />}
      error={<SlidesMessage text={t("Slides.loadError")} compact={place !== "rail"} />}
      className="flex min-h-0 flex-1 flex-col"
    >
      {sheet ? (
        <button
          ref={opener}
          type="button"
          data-tool="slides"
          aria-haspopup="dialog"
          aria-expanded={open}
          title={t("Slides.open")}
          onClick={() => view.setOpen(true)}
          className={`flex w-full shrink-0 items-center rounded-lg bg-panel text-start transition-colors hover:bg-surface ${side ? "min-h-14 gap-2 p-1.5" : "h-14 gap-3 pe-3.5 ps-1.5"}`}
        >
          <span dir="ltr" aria-hidden="true" data-slide-thumb="" style={{ width: thumbWidth, aspectRatio: ratio }} className="block shrink-0 overflow-hidden rounded-md border-2 border-live bg-surface">
            {now !== null && numPages > 0 ? <Page pageNumber={now} width={thumbWidth - FRAME_WIDTH} renderTextLayer={false} renderAnnotationLayer={false} loading={null} /> : null}
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-snug">
            <span className="truncate text-sm font-semibold text-ink">
              {side || now === null ? t("slides") : `${t("slides")} · ${t("Slides.nowSlide", { number: number(now) })}`}
            </span>
            <span className={`text-xs text-ink-2 ${side ? "" : "truncate"}`}>{inTopic > 0 ? t("Slides.topicCount", { count: number(inTopic) }) : total}</span>
          </span>
          {side ? null : <Chevron className="h-5 w-5 shrink-0 rotate-180 text-ink-2" />}
        </button>
      ) : null}

      <motion.section
        ref={panel}
        {...(sheet && !side ? drag.sheet : {})}
        drag={sheet && !side ? "y" : false}
        role={sheet ? "dialog" : undefined}
        aria-label={sheet ? t("slides") : undefined}
        tabIndex={sheet ? -1 : undefined}
        data-state={sheet ? (open ? "open" : "closed") : undefined}
        inert={!shown || over}
        onKeyDown={(event) => {
          if (!open || event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          closeSheet();
        }}
        className={
          sheet
            ? `session-slides-sheet flex flex-col bg-surface-3 text-ink shadow-lift focus-visible:outline-offset-[-2px] ${side ? "rounded-e-[1.5rem] data-[state=open]:animate-board-in" : "bcn-sheet rounded-t-[1.5rem]"} ${open ? "" : "invisible"}`
            : strip
              ? "flex h-[min(25svh,100%)] flex-col gap-1.5 rounded-lg bg-panel pb-1 pt-2"
              : "flex min-h-0 flex-1 flex-col rounded-lg border border-line bg-panel"
        }
      >
        {sheet ? (
          <div inert={large !== null}>
            <SheetHeader side={side} drag={drag} onClose={closeSheet}>
              {heading}
              {following}
            </SheetHeader>
          </div>
        ) : (
          <div className={`flex shrink-0 items-center gap-3 ${strip ? "h-7 pe-2 ps-3" : "border-b border-line py-1.5 pe-2.5 ps-4"}`}>
            {heading}
            {following}
          </div>
        )}
        <ol
          ref={listRef}
          aria-label={t("slides")}
          inert={sheet && large !== null}
          className={`relative flex min-h-0 flex-1 overscroll-contain ${
            strip ? "no-scrollbar gap-2.5 overflow-x-auto px-3" : "flex-col gap-2.5 overflow-y-auto px-4 py-3 [scrollbar-width:thin]"
          }`}
        >
          {feedPages(numPages).map((page) => {
            const mark = slideMark(page, { now, topicPages });
            const target = targetFor(page);
            return (
              <Thumb
                key={page}
                page={page}
                mark={mark}
                width={width}
                slideWidth={slideWidth}
                ratio={ratio}
                drawn={shown && !covered && near.has(page)}
                observe={observeItem}
                nowLabel={strip || !live ? t("Slides.now") : t("phase.live")}
                live={live}
                onOpen={() => view.setLarge(page)}
                explain={target ? { target, onClick: () => explainSlide(page, target), short: strip } : null}
              />
            );
          })}
        </ol>
        {sheet && large !== null ? (
          <LargeSlideSheet
            over
            side={side}
            page={large}
            numPages={numPages}
            ratio={ratio}
            target={targetFor(large)}
            onGo={(page) => view.setLarge(clampPage(page, numPages))}
            onBack={backToFeed}
            onClose={closeSheet}
            onExplain={(target) => explainSlide(large, target)}
          />
        ) : null}
      </motion.section>

      {over ? (
        <LargeSlideSheet
          over={false}
          side={false}
          page={large}
          numPages={numPages}
          ratio={ratio}
          target={targetFor(large)}
          onGo={(page) => view.setLarge(clampPage(page, numPages))}
          onBack={null}
          onClose={closeSheet}
          onExplain={(target) => explainSlide(large, target)}
        />
      ) : null}
      <SlidesZoom
        page={largeIn === "screen" ? large : null}
        numPages={numPages}
        ratio={ratio}
        target={large === null ? null : targetFor(large)}
        covered={covered}
        onGo={(page) => view.setLarge(clampPage(page, numPages))}
        onClose={() => view.setLarge(null)}
        onExplain={(target) => {
          view.setLarge(null);
          view.setFollowing(true);
          explain?.onExplain(target);
        }}
      />
    </Document>
  );
}
