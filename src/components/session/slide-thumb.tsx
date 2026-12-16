"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import type { ExplainTarget, SlideMark } from "@/lib/session/slides";
import { PulseDot } from "./pulse-dot";
import type { ObserveItem } from "./use-near-pages";

/** Its frame: green on the slide the explanation is on, a quieter green on the topic's other slides. Two pixels in every mark, so a slide does not change size when its mark does */
const FRAME: Record<SlideMark, string> = {
  now: "border-live",
  topic: "border-live/45",
  other: "border-line",
};
export const FRAME_WIDTH = 4;

/** One slide of the feed: the page at the card's width and the file's aspect ratio (drawn only when it is near the view), and under it its number and either the «الآن» (Now) label or
    "اشرح السلايد" (Explain the slide). Pressing the slide opens it large. */
export function Thumb({
  page,
  mark,
  width,
  slideWidth,
  ratio,
  drawn,
  observe,
  nowLabel,
  live,
  onOpen,
  explain,
}: {
  page: number;
  mark: SlideMark;
  /** The card's width: a narrow page keeps room for the line under it */
  width: number;
  /** The slide's own width in the card */
  slideWidth: number;
  ratio: number;
  drawn: boolean;
  observe: ObserveItem;
  nowLabel: string;
  /** The explanation is being heard now: the dot beside the label pulses */
  live: boolean;
  onOpen: () => void;
  /** Null for a slide no other topic teaches. `short` is the strip, where the card is as wide as two words */
  explain: { target: ExplainTarget; onClick: () => void; short: boolean } | null;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = format.number(page, { numberingSystem: "latn" });
  return (
    <li ref={observe} data-page={page} data-mark={mark} style={{ width }} className="flex shrink-0 flex-col gap-1">
      <button
        type="button"
        data-slide-card=""
        onClick={onOpen}
        aria-current={mark === "now" ? "true" : undefined}
        aria-label={t("Slides.enlargeSlide", { number })}
        style={{ width: slideWidth }}
        className={`mx-auto block overflow-hidden rounded-md border-2 bg-surface focus-visible:outline-offset-[-3px] ${FRAME[mark]}`}
      >
        <span dir="ltr" style={{ aspectRatio: ratio }} className="block w-full overflow-hidden">
          {drawn && slideWidth > FRAME_WIDTH ? (
            <Page pageNumber={page} width={slideWidth - FRAME_WIDTH} renderTextLayer={false} renderAnnotationLayer={false} loading={null} />
          ) : null}
        </span>
      </button>
      {/* The line is 28px high and the press area of its button is 44px: it overlaps the slide's edge above it and the gap below it */}
      <div className="flex h-7 items-center justify-between gap-1.5 text-xs">
        <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
          {mark === "topic" ? <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-pill bg-live/70" /> : null}
          <span className="truncate">{t("Slides.slide", { number })}</span>
          {mark === "topic" ? <span className="sr-only">{t("Slides.ofTopic")}</span> : null}
        </span>
        {mark === "now" ? (
          <span className="flex shrink-0 items-center gap-1.5 font-semibold text-live">
            <PulseDot live pulse={live} className="h-2 w-2" />
            {nowLabel}
          </span>
        ) : explain ? (
          <ExplainButton target={explain.target} onClick={explain.onClick} short={explain.short} />
        ) : null}
      </div>
    </li>
  );
}

/* A button in the inverted style (ink on the ground), not amber: amber is for the one primary action on the screen. The name and hint carry the topic
   that the jump starts from. The touch area is 44px on both axes and the visible capsule is smaller than it. */
export function ExplainButton({ target, onClick, short = false }: { target: ExplainTarget; onClick: () => void; short?: boolean }) {
  const t = useTranslations("Session");
  const name = t("Slides.explainFrom", { topic: target.title });
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      title={name}
      className="group relative -my-2 flex h-11 min-w-11 shrink-0 items-center justify-center rounded-pill"
    >
      <span className="rounded-pill bg-ink px-2.5 py-1 text-xs font-semibold leading-tight text-ground transition-colors group-hover:bg-ink-2">
        {t(short ? "Slides.explainShort" : "Slides.explain")}
      </span>
    </button>
  );
}
