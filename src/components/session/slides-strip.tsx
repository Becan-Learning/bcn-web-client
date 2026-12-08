"use client";

import type { RefObject } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ExpandIcon } from "@/components/becan/icons";
import type { ExplainTarget, SlideMark, SlideStrip } from "@/lib/session/slides";
import { Thumb } from "./slide-thumb";
import { useSize, type ObserveItem } from "./slides-observers";

/* ما حول مصغّرات `strip` في ارتفاع البطاقة: حشوها (8 + 10)، وسطر رأسها (44) وفجوته (6)، وسطر تحت المصغّر (44) وفجوته (4) */
const STRIP_CHROME = 116;
/* مصغّر أصغر من هذا لا يُقرأ منه شيء: البطاقة رأسها وحده (والتكبير فيه) */
const STRIP_MIN_THUMB = 72;

/** `strip` (`compact`): بطاقة برأسها («الآن · السلايد 12»، وموضعه بين سلايدات الموضوع، والتكبير)، وتحته شريط أفقي يلتقط كل مصغّر:
    السلايد المعروض أولًا بإطار أخضر حين يشرحه المعلّم، ثم سلايدات الموضوع (أو التالية) وكلٌّ منها بـ«اشرح السلايد». المصغّر بأكبر
    ما يتّسع له الارتفاع المتاح (يُقاس) ولا يزيد على نحو نصف العرض، فيطلّ ما بعده. النقر على مصغّر يكبّره (لا يُقرأ صغيرًا على
    الهاتف)، وإغلاق التكبير يتركه المعروض. */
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
  /* عرض البطاقة ناقص حشوها (2 × 14) */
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
            /* «اشرح السلايد» على كل مصغّر غير المعروض، وعلى المعروض حين اختاره الطالب (ليس ما يشرحه المعلّم) */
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
