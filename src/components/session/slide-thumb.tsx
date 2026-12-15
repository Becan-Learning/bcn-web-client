"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import type { ExplainTarget } from "@/lib/session/slides";
import type { ObserveItem } from "./slides-observers";

/* What all the shapes of the slides board draw: the thumbnail in a strip, and the "اشرح السلايد" (Explain the slide) button. */

/** Thumbnail in a strip (`panel` and `strip`): the slide at the thumbnail's width and the file's aspect ratio (drawn when it nears the viewport), with its number below it and "اشرح السلايد" (Explain the slide)
    when it leads to another topic. Clicking selects it (`panel`) or enlarges it (`strip`). */
export function Thumb({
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
  /** The thumbnail's frame and corners */
  frame: string;
  /** The frame's width on both sides in pixels: subtracted from the page width */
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

/* A button in the inverted style (ink on the ground), not amber: amber is for the one primary action on the screen. The name and hint carry the topic
   that the jump starts from. The touch area is 44px and the visible capsule is shorter than it. */
export function ExplainButton({ target, onClick }: { target: ExplainTarget; onClick: () => void }) {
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
