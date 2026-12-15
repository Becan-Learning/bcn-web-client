"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { PanelHideIcon } from "@/components/becan/icons";
import { lateImport } from "@/lib/session/late-load";
import type { ExplainTarget, SlidePage } from "@/lib/session/slides";
import { LateLoadFailed } from "./late-load-failed";
import type { Arrangement } from "./use-session-layout";

/* Slides beside or below the stage: the source page the lesson is explaining right now (`snapshot().slide`). The viewer (pdf.js) is heavy and does not run
   on the server, so it is loaded lazily when there is a page to show; with no source for the topic or its lesson, a quiet message takes its place.

   Its shape follows the screen arrangement (`slidesShape`): on `compact`, a card with a horizontal strip (`strip`). On `wide`, a board with a header («السلايدات», how many of them belong to this
   topic, and the hide button), the current slide large and a thumbnail strip below it (`panel`), or a small card when the chat opens over it (`card`). The viewer
   stays in the same place in the tree in every shape, so the file is not reloaded and the student's selection is not lost when the chat opens and closes or the arrangement changes. */

/** The slides board shape: `panel` the current slide large with the topic's thumbnails below it; `card` a small card for the current slide when the chat takes
    the column (both on `wide`); `strip` the `compact` card: the current slide first in a horizontal strip followed by the topic's slides. Enlarging and selection
    are the same in all three. */
export type SlidesShape = "panel" | "card" | "strip";

/** The slides shape in each arrangement: `strip` on `compact`, and on `wide` a board unless the chat is open over it (`chatOver`), then a card. There are no slides in the
    full-screen board (`useSlidesState` hides them), so their shape is not drawn there. */
export function slidesShape(arrangement: Arrangement, chatOver: boolean): SlidesShape {
  if (arrangement === "compact") return "strip";
  return chatOver ? "card" : "panel";
}

/** "اشرح السلايد" (Explain the slide): the jump target for a page (the first topic that explains it), or null for no button; the jump itself is like the index jump. */
export type SlidesExplain = {
  targetFor: (page: number) => ExplainTarget | null;
  onExplain: (target: ExplainTarget) => void;
};

type PdfViewer = typeof import("./slides-pdf").SlidesPdf;
/** The viewer once it has loaded, so a pane mounted later draws it at once instead of showing the loading message again */
let loadedViewer: PdfViewer | null = null;

/** The viewer chunk loads when there is a page to show, not with the page. A failed load shows the connection-failed message with a reload button (`LateLoadFailed`) in the viewer's place. */
function useSlidesPdf(): { viewer: PdfViewer | null; failed: boolean } {
  const [state, setState] = useState<{ viewer: PdfViewer | null; failed: boolean }>({ viewer: loadedViewer, failed: false });
  useEffect(() => {
    if (loadedViewer) return;
    let live = true;
    lateImport("the slides viewer", () => import("./slides-pdf")).then(
      (module) => {
        loadedViewer = module.SlidesPdf;
        if (live) setState({ viewer: module.SlidesPdf, failed: false });
      },
      () => {
        if (live) setState({ viewer: null, failed: true });
      },
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}

function LoadingSlides() {
  const t = useTranslations("Session");
  return <SlidesMessage text={t("loadingSlides")} />;
}

/** The viewer, or the loading message while its chunk loads, or the failure with its reload action. It stays in the same place in the tree (`SlidesPane`'s comment). */
function LazySlidesPdf(props: ComponentProps<PdfViewer>) {
  const { viewer: Viewer, failed } = useSlidesPdf();
  if (Viewer) return <Viewer {...props} />;
  if (failed) {
    return (
      <div className={`flex items-center justify-center rounded-lg border border-line bg-panel p-4 text-sm ${props.shape === "strip" ? "shrink-0" : "min-h-24 flex-1"}`}>
        <LateLoadFailed className="justify-center text-center" />
      </div>
    );
  }
  return <LoadingSlides />;
}

export function SlidesPane({
  slide,
  url,
  explain,
  shape,
  pages,
  onHide,
  onShowAll,
}: {
  slide: SlidePage | null;
  url: string | null;
  explain?: SlidesExplain;
  shape: SlidesShape;
  /** The file pages the current topic explains (`LessonTopic.slides`); empty means the pages after the current one */
  pages: readonly number[];
  /** The hide button in the board header (`panel`) */
  onHide: () => void;
  /** "كل السلايدات" (All slides) in the small card (`card`) */
  onShowAll: () => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const count = pages.length;
  const panel = shape === "panel";
  /* The same wrapper in every shape (the card with its strip flattens itself on `compact`), so the viewer keeps its place in the tree */
  return (
    <section
      aria-label={t("slides")}
      className={`flex min-h-0 flex-col ${
        shape === "strip" ? "flex-1" : `rounded-lg border border-line bg-panel ${panel ? "flex-1 gap-3.5 p-4" : "shrink-0 p-3"}`
      }`}
    >
      {panel ? (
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
        <SlidesMessage text={t("Slides.none")} compact={shape === "strip"} />
      ) : (
        /* Another file is a new board: it does not inherit the previous file's page count or the student's selection in it */
        <LazySlidesPdf key={url} url={url} tutorPage={slide.page} explain={explain} shape={shape} pages={pages} onShowAll={onShowAll} />
      )}
    </section>
  );
}

/** The slides board state before the viewer loads, when it fails, or with no source. `compact`: as tall as its text, it does not fill the board's place (mobile) */
export function SlidesMessage({ text, compact = false }: { text: string; compact?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-line bg-panel p-4 text-center text-sm leading-base text-ink-2 ${compact ? "shrink-0" : "min-h-24 flex-1"}`}
    >
      {text}
    </div>
  );
}
