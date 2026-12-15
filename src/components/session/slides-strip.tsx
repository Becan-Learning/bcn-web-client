"use client";

import type { RefObject } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ExpandIcon } from "@/components/becan/icons";
import type { ExplainTarget, SlideMark, SlideStrip } from "@/lib/session/slides";
import { Thumb } from "./slide-thumb";
import type { ObserveItem } from "./use-seen-pages";
import { useSize } from "./use-size";

/* What surrounds the `strip` thumbnails in the card's height: its padding (8 + 10), its header line (44) and gap (6), and the line below the thumbnail (44) and its gap (4) */
const STRIP_CHROME = 116;
/* Nothing can be read from a thumbnail smaller than this: the card is its header alone (with enlarging in it) */
const STRIP_MIN_THUMB = 72;

/** `strip` (`compact`): a card with its header («الآن · السلايد 12» (Now · Slide 12), its position among the topic's slides, and enlarging), and below it a horizontal strip that captures each thumbnail:
    the displayed slide first with a green frame when the tutor is explaining it, then the topic's slides (or the following ones), each with "اشرح السلايد" (Explain the slide). The thumbnail is as large
    as the available height allows (measured) and no more than about half the width, so the next one peeks out. Tapping a thumbnail enlarges it (it cannot be read small on
    a phone), and closing the enlarged view leaves it as the displayed one. */
export function StripSlides({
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
  inTopic: SlideStrip["inTopic"];
  listRef: RefObject<HTMLOListElement | null>;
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
  /* The card's width minus its padding (2 × 14) */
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
            /* "اشرح السلايد" (Explain the slide) on every thumbnail other than the displayed one, and on the displayed one when the student chose it (not what the tutor is explaining) */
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
