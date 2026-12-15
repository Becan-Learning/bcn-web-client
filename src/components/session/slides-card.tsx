"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";

/** `card` (`wide` with the chat taking the column): the current slide as a thumbnail (enlarged on click), its number, and "كل السلايدات" (All slides) puts the board back above the chat.
    In a narrow column (`wide` on a 1024 screen) the button drops to a line below it so the text is not squeezed to one word per line. */
export function CardSlide({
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
