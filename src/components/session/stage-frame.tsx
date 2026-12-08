"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Lang } from "@becan/player";
import type { ProgressFeed } from "@/lib/session/screen-snapshot";
import { directionOf } from "@/i18n/direction";

/* المسرح وما حوله في كل ترتيبات الشاشة: الإطار، والنصّ المنطوق، وعنوان الموضوع، وخطّ التقدّم. مقاساتها ومواضعها من الترتيب
   (`session-layout.tsx`). */

/** المسرح الحيّ: عنصر svg واحد للحصة كلها يرسم فيه المحرّك، ومعالجات النقر والمؤشّر عليه. */
export type StageHandle = {
  svg: SVGSVGElement;
  handlers: Pick<React.ComponentProps<"div">, "onPointerMove" | "onPointerLeave" | "onClick">;
};

/** ينشئ عنصر المسرح خارج React: المحرّك يرتبط به مرة واحدة، والترتيبات تنقله إلى إطارها (`StageFrame`) بلا إعادة إنشاء للجلسة. */
export function createStageSvg(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  /* للنقر بالمؤشر وحده؛ مكافئه لقارئ الشاشة ولوحة المفاتيح أزرار الاختيار في الشريط، والنصّ المنطوق تحته */
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.tour = "stage";
  return svg;
}

/**
 * إطار المسرح: يضمّ عنصر المسرح الحيّ (`StageHandle.svg`) ما دام مركَّبًا. الإطار نفسه في المكان نفسه من الشجرة في كل ترتيب
 * (`SessionLayout`)، فتبدّل الترتيب (قلب الجوال، السبورة بملء الشاشة، عبور 64rem) لا يركّب إطارًا جديدًا؛ وإن رُكّب (أول الحصة،
 * أو إطار آخر يومًا) انتقل إليه العنصر نفسه في الإيداع ذاته قبل الرسم، فلا تُعاد التحية ولا يُفقد ما رُسم.
 *
 * الحجم على الإطار لا على الـsvg: المحرّك يكتب `class="bcn-stage"` عليه فيمحو أي صنف. الـsvg يُنسَّق بمحدّدات الأبناء وخلفيته لون
 * المسرح `--c-bg` الذي يضبطه المحرّك عليه، فيملأ الإطار كله خلف الرسم المتوسّط (`xMidYMid meet`). النقر يُحسب بإحداثيات الشاشة،
 * و`tapAt`/`handleTap` يعرفان أين يقع الرسم داخل الإطار. `children` فوق المسرح (زرّ ملء الشاشة) خارج منطقة النقر. الإطار مرساة خطوة
 * «اضغط على السبورة» في جولة أول حصة (`data-tour`).
 */
export function StageFrame({ stage, className, children }: { stage: StageHandle; className: string; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    element.appendChild(stage.svg);
    return () => {
      if (stage.svg.parentNode === element) element.removeChild(stage.svg);
    };
  }, [stage.svg]);
  return (
    <div data-tour="stage" className={`relative overflow-hidden rounded-lg border border-line ${className}`}>
      <div
        ref={host}
        {...stage.handlers}
        className="absolute inset-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full [&>svg]:bg-[var(--c-bg)]"
      />
      {children}
    </div>
  );
}

/** النصّ المنطوق تحت المسرح: لا سطر قبل نطقه (النمط ٢). سطران محجوزان (ارتفاعه من الترتيب) وجملة أطول تُمرَّر داخل مكانها، فلا
    يقفز شيء حين تأتي أو تزول. */
export function Caption({ text, lang, className, inert }: { text: string; lang: Lang; className: string; inert: boolean }) {
  return (
    <p lang={lang} dir={directionOf(lang)} inert={inert} className={`shrink-0 overflow-y-auto text-center leading-[1.75] text-ink-2 ${className}`}>
      {text}
    </p>
  );
}

/** موضع الطالب وعنوان الموضوع: `h1` الشاشة الوحيد. العنوان محتوى بلغة الشرح، والسطر فوقه بلغة الواجهة. مقاسه من الترتيب: كبير فوق
    المسرح (`wide`)، ومتوسّط في الشريط العلوي (`compact`)، وصغير بجانب السبورة بملء الشاشة (`board`). */
export function StageHeading({ kicker, title, lang }: { kicker: string; title: string; lang: Lang }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate text-xs leading-snug text-ink-2 wide:text-[0.8125rem] wide:leading-base">{kicker}</p>
      <h1
        lang={lang}
        dir={directionOf(lang)}
        title={title}
        className="truncate text-lg font-bold leading-snug tracking-tight text-ink wide:text-[1.75rem] wide:leading-tight board:text-[0.9375rem]"
      >
        {title}
      </h1>
    </div>
  );
}

/** أين بلغ المقطع الجاري: خطّ رفيع على حافة الشريط العليا (زينة؛ الحالة تُقال نصًّا بجانبه). يُكتب مع كل إطار على العنصر نفسه
    (`scaleX`، بلا تخطيط) لا بحالة React، فلا تُعاد الشاشة كل إطار. */
export function ProgressLine({ feed }: { feed: ProgressFeed }) {
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = () => {
      const element = line.current;
      if (!element) return;
      const value = feed.get();
      element.style.opacity = value === null ? "0" : "";
      element.style.transform = `scaleX(${value ?? 0})`;
    };
    paint();
    return feed.subscribe(paint);
  }, [feed]);
  return (
    <span
      ref={line}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-ink/70 ltr:origin-left rtl:origin-right"
    />
  );
}
