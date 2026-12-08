"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import type { ExplainTarget } from "@/lib/session/slides";
import type { ObserveItem } from "./slides-observers";

/* ما ترسمه أشكال لوح السلايدات كلها: المصغّر في شريط، وزرّ «اشرح السلايد». */

/** مصغّر في شريط (`panel` و`strip`): السلايد بعرض المصغّر ونسبة الملف (يُرسم حين يقترب من المرأى)، وتحته رقمه و«اشرح السلايد»
    حين يقود إلى موضوع آخر. النقر يختاره (`panel`) أو يكبّره (`strip`). */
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
  /** إطار المصغّر وزواياه */
  frame: string;
  /** عرض الإطار من الجهتين بالبكسل: يُطرح من عرض الصفحة */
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

/* زرّ بنمط معكوس (حبر على الأرضية) لا كهرماني: الكهرماني للفعل الرئيسي الواحد في الشاشة. الاسم والتلميح يحملان الموضوع
   الذي يبدأ منه القفز. منطقة اللمس 44px والكبسولة المرئية أقصر منها. */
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
