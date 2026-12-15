"use client";

import type { RefObject } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import { ExpandIcon } from "@/components/becan/icons";
import type { ExplainTarget, SlideMark } from "@/lib/session/slides";
import { ExplainButton, Thumb } from "./slide-thumb";
import type { ObserveItem } from "./use-seen-pages";
import type { Size, SizeRef } from "./use-size";

/** `panel` (the side-column board on `wide`): the current slide large at the file's aspect ratio (it fits the whole space without cropping) with a line above it, not above
    its content (the "الآن" (Now) tag or the selected slide's number, "اشرح السلايد", and "تكبير" (Enlarge)), and below it a horizontal thumbnail strip: choosing a thumbnail makes it the large one until
    the tutor moves on. `SlidesPdf` measures the column and strip sizes and they stay with it, so the large slide does not flash empty when this shape returns. */
export function PanelSlides({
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
  bigRef: SizeRef;
  bigBox: Size;
  strip: number[];
  stripLabel: string;
  stripRef: SizeRef;
  stripBox: Size;
  listRef: RefObject<HTMLOListElement | null>;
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
  /* The large slide is the biggest the column can hold after its line (44px and an 8px gap) and the strip (and a 12px gap), so the strip sticks below it and any surplus stays
     at the bottom of the column. The frame is 2px on each side */
  const below = 44 + 8 + (strip.length > 0 ? stripBox.height + 12 : 0);
  const bigWidth = Math.max(0, Math.floor(Math.min(bigBox.width, (bigBox.height - below) * ratio)) - 4);
  /* Three thumbnails across the strip's width, with a 10px gap between them */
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
