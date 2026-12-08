"use client";

import type { RefObject } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import { ExpandIcon } from "@/components/becan/icons";
import type { ExplainTarget, SlideMark } from "@/lib/session/slides";
import { ExplainButton, Thumb } from "./slide-thumb";
import type { ObserveItem, Size, SizeRef } from "./slides-observers";

/** `panel` (لوح العمود الجانبي على `wide`): السلايد الجاري كبيرًا بنسبة الملف (يتّسع في المكان كله بلا قصّ) بسطر فوقه لا فوق
    محتواه (وسم «الآن» أو رقم السلايد المختار و«اشرح السلايد»، و«تكبير»)، وتحته شريط مصغّرات أفقي: اختيار مصغّر يجعله الكبير حتى
    ينتقل المعلّم. مقاس العمود والشريط يقيسهما `SlidesPdf` ويبقيان معه، فلا يومض السلايد الكبير فارغًا حين يعود هذا الشكل. */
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
  /* السلايد الكبير أكبر ما يتّسع له العمود بعد سطره (44px وفجوة 8px) والشريط (وفجوة 12px)، فيلتصق الشريط تحته ويبقى ما زاد
     أسفل العمود. الإطار 2px من كل جهة */
  const below = 44 + 8 + (strip.length > 0 ? stripBox.height + 12 : 0);
  const bigWidth = Math.max(0, Math.floor(Math.min(bigBox.width, (bigBox.height - below) * ratio)) - 4);
  /* ثلاث مصغّرات في عرض الشريط، والفجوة بينها 10px */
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
