"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { motion } from "motion/react";
import { Chevron, CloseIcon } from "@/components/becan/icons";
import { zoomKeyTarget, type ExplainTarget } from "@/lib/session/slides";
import { LargeSlide } from "./large-slide";
import { SheetGrab } from "./sheet-grab";
import { ExplainButton } from "./slide-thumb";
import { useSheetDrag } from "./use-sheet-drag";

/* The slides' sheet on a phone (`.session-slides-sheet`): from the bottom over the lower part of an upright page, and from the start side of a phone on its side (`side`). It is placed inside the
   slides' own document, not in a portal, so the feed and the PDF are the same ones wherever they are shown. It is not modal: the Stage above it goes on, and what it covers is out of focus
   (`SessionLayout`). It closes with its button, Escape, or dragging it down by its header. */

/** The sheet's button to close it */
function CloseButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("Session");
  return (
    <button
      type="button"
      data-sheet-close=""
      onClick={onClick}
      aria-label={t("Slides.close")}
      title={t("Slides.close")}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-ink/10"
    >
      <CloseIcon className="h-5 w-5" />
    </button>
  );
}

export function SheetHeader({ side, drag, onClose, children }: { side: boolean; drag: ReturnType<typeof useSheetDrag>; onClose: () => void; children: ReactNode }) {
  const row = (
    <>
      {children}
      <CloseButton onClick={onClose} />
    </>
  );
  return side ? <div className="flex min-h-11 shrink-0 items-center gap-2.5 pb-1 pe-1 ps-4">{row}</div> : <SheetGrab drag={drag}>{row}</SheetGrab>;
}

/** A slide large in a sheet: on its own over the strip of an upright phone, or over the feed inside the feed's sheet (`onBack`: the way back to it) */
export function LargeSlideSheet({ page, numPages, ratio, target, side, over, onGo, onBack, onClose, onExplain }: {
  page: number;
  numPages: number;
  ratio: number;
  target: ExplainTarget | null;
  side: boolean;
  /** It fills the feed's sheet rather than being a sheet itself */
  over: boolean;
  onGo: (page: number) => void;
  onBack: (() => void) | null;
  onClose: () => void;
  onExplain: (target: ExplainTarget) => void;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const drag = useSheetDrag(onClose);
  const root = useRef<HTMLElement>(null);
  /* Focus comes with it, so the keys work and a screen reader says what opened. Where it returns belongs to who opened it (`SlidesPdf`) */
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  const title = t("Slides.slideOf", { number: number(page), total: number(numPages) });
  return (
    <motion.section
      ref={root}
      {...(over || side ? {} : drag.sheet)}
      data-state="open"
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        const to = event.key === "Escape" ? null : zoomKeyTarget(event.key, locale, page, numPages);
        if (event.key !== "Escape" && to === null) return;
        event.preventDefault();
        event.stopPropagation();
        if (to !== null) onGo(to);
        else if (onBack) onBack();
        else onClose();
      }}
      className={`flex flex-col bg-surface-3 text-ink focus-visible:outline-offset-[-2px] ${
        over ? "absolute inset-0 z-10 rounded-[inherit]" : "session-slides-sheet bcn-sheet rounded-t-[1.5rem] shadow-lift"
      } ${over ? "[padding-bottom:inherit] [padding-inline-start:inherit]" : ""}`}
    >
      <SheetHeader side={side} drag={drag} onClose={onClose}>
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="-ms-3 inline-flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md pe-2 ps-1.5 text-sm font-semibold text-ink transition-colors hover:bg-ink/10"
          >
            <Chevron className="h-5 w-5 shrink-0 ltr:rotate-90 rtl:-rotate-90" />
            <span className="truncate">{t("Slides.backToFeed")}</span>
          </button>
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{t("Slides.slide", { number: number(page) })}</h2>
        )}
        {target ? <ExplainButton target={target} onClick={() => onExplain(target)} /> : null}
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-3">
        <LargeSlide page={page} numPages={numPages} ratio={ratio} onGo={onGo} />
      </div>
    </motion.section>
  );
}
