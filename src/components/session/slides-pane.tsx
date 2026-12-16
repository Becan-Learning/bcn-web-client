"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { lateImport } from "@/lib/session/late-load";
import type { ExplainTarget, SlidePage } from "@/lib/session/slides";
import { LateLoadFailed } from "./late-load-failed";
import type { Arrangement } from "./use-session-layout";

/* The slides beside or under the Stage: every page of the source file the lesson is explaining from right now (`snapshot().slide`). The viewer (pdf.js) is heavy and does not run
   on the server, so it is loaded lazily when there is a page to show; with no source for the topic or its lesson, a quiet message takes its place.

   Where it is follows the screen's layout (`slidesPlace`), and the viewer stays in the same place in the tree everywhere, so the file is not loaded again and the feed keeps its scroll when the chat
   opens and closes or the layout changes. */

/** `rail` a column beside the Stage (`wide`); `strip` a line of slides under it (upright, when there is room); `bar` one line that opens the feed in a sheet (upright, with no room for the
    strip); `button` the Slides button of a phone on its side, which opens the feed in a side sheet. */
export type SlidesPlace = "rail" | "strip" | "bar" | "button";

/** The strip is a quarter of the page's height and no shorter than this: under it nothing can be read in a slide, so the one-line bar takes its place (pixels) */
export const STRIP_MIN = 150;

/** Where the slides are, from the layout and the height left between the Stage and the controls (`room`; zero before it is measured). On the full-screen board they are not drawn. */
export function slidesPlace(arrangement: Arrangement, room: number): SlidesPlace {
  switch (arrangement) {
    case "phone-landscape":
      return "button";
    case "short-phone":
      return "bar";
    case "phone":
    case "tablet":
      return room > 0 && room < STRIP_MIN ? "bar" : "strip";
    case "wide":
    case "board":
      return "rail";
  }
}

/** Where a slide opens large: over the whole screen from the rail and from a tablet's strip, and in a sheet on a phone (and in the feed's own sheet wherever the feed is in one) */
export function largeSlideIn(arrangement: Arrangement, place: SlidesPlace): "screen" | "sheet" {
  return place === "rail" || (place === "strip" && arrangement === "tablet") ? "screen" : "sheet";
}

/** What the student chose in the slides: it is kept in the screen (`useSlidesState`), so it outlives a change of file and of layout */
export type SlidesView = {
  /** The feed goes with the explanation */
  following: boolean;
  setFollowing: (following: boolean) => void;
  /** The slide shown large, or null */
  large: number | null;
  setLarge: (page: number | null) => void;
  /** The feed's sheet is open (`bar` and `button`) */
  open: boolean;
  setOpen: (open: boolean) => void;
};

/** A sheet of slides is over the page: the feed's own, or a large slide over a phone's strip */
export function slidesSheetOpen(place: SlidesPlace, largeIn: "screen" | "sheet", view: Pick<SlidesView, "open" | "large">): boolean {
  return place === "bar" || place === "button" ? view.open || view.large !== null : largeIn === "sheet" && view.large !== null;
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

/** The viewer, or the loading message while its chunk loads, or the failure with its reload action. It stays in the same place in the tree (the comment above). */
function LazySlidesPdf(props: ComponentProps<PdfViewer>) {
  const t = useTranslations("Session");
  const { viewer: Viewer, failed } = useSlidesPdf();
  if (Viewer) return <Viewer {...props} />;
  const compact = props.place !== "rail";
  if (failed) {
    return (
      <div className={`flex items-center justify-center rounded-lg border border-line bg-panel p-4 text-sm ${compact ? "shrink-0" : "min-h-24 flex-1"}`}>
        <LateLoadFailed className="justify-center text-center" />
      </div>
    );
  }
  return <SlidesMessage text={t("loadingSlides")} compact={compact} />;
}

export function SlidesPane({
  slide,
  url,
  ...viewer
}: {
  slide: SlidePage | null;
  url: string | null;
} & Omit<ComponentProps<PdfViewer>, "url" | "tutorPage">) {
  const t = useTranslations("Session");
  return (
    <section aria-label={t("slides")} className="flex min-h-0 flex-1 flex-col">
      {!slide || !url ? (
        <SlidesMessage text={t("Slides.none")} compact={viewer.place !== "rail"} />
      ) : (
        /* Another file is another feed: it does not inherit the previous file's page count or its scroll */
        <LazySlidesPdf key={url} url={url} tutorPage={slide.page} {...viewer} />
      )}
    </section>
  );
}

/** What the slides say before the viewer loads, when it fails, or with no source. `compact`: as tall as its text, it does not fill the place (everywhere but the rail) */
export function SlidesMessage({ text, compact = false }: { text: string; compact?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-line bg-panel text-center text-sm leading-base text-ink-2 ${compact ? "min-h-14 shrink-0 px-3 py-1.5" : "min-h-24 flex-1 p-4"}`}
    >
      {text}
    </div>
  );
}
