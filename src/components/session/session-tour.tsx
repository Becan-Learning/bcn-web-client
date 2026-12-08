"use client";

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Popover } from "radix-ui";
import { CloseIcon } from "@/components/becan/icons";
import { hasSeenTour, markTourSeen } from "@/lib/session/tour";
import { directionOf } from "@/i18n/direction";

/* جولة أول حصة: ثلاث خطوات (اسأل · النقر على المسرح · الإيقاف) تشير كلٌّ إلى عنصرها في الشاشة، وتُعرض مرة واحدة لكل حساب.

   اللحظة: حين يظهر شريط التحكّم أول مرة (`ready`)، أي بعد أن بدأت التحية وجهزت اللقطة الأولى، وهي ساكنة تنتظر الطالب
   بلا حدّ، فلا تنافس زرّ «ابدأ». الجولة لا تحجب شيئًا (Radix Popover غير مشروط: لا حبس تركيز ولا طبقة فوق الصفحة)، ولا تلمس
   الصوت ولا المدرّس: لا تضغط ولا تركّز صندوق «اسأل» (التركيز نيّة تفتح نقاشًا، ADR 0003)، ولا تتطلب الضغط على «وقّف».
   تُحسب «شُوهدت» لحظة ظهورها، فمن أغلقها أو غادر في منتصفها لا تعود له.

   المراسي بسمات `data-tour` داخل جذر الشاشة (`ask` · `stage` · `pause`)؛ وزرّ الإيقاف لا يُرسم إلا حين يكون هناك صوت يُوقَف، فإن غاب
   أُشير إلى شريط التحكّم (`controls`). الموضع يُحسب كل إطار من العنصر الحيّ، فيتبع تغيّر الشريط بعد «ابدأ». */

const STEPS = ["ask", "stage", "pause"] as const;
type TourStep = (typeof STEPS)[number];

const PLACEMENT: Record<TourStep, { side: "top" | "bottom"; offset: number }> = {
  ask: { side: "top", offset: 10 },
  stage: { side: "bottom", offset: 8 },
  pause: { side: "top", offset: 10 },
};

export function SessionTour({
  accountId,
  ready,
  root,
}: {
  accountId: string;
  /** الشريط ظاهر وبلا خطأ ولا نهاية: ما تشير إليه الجولة موجود */
  ready: boolean;
  /** جذر الشاشة الذي تُبحث فيه المراسي */
  root: RefObject<HTMLElement | null>;
}) {
  const [seen] = useState(() => hasSeenTour(accountId));
  const [closed, setClosed] = useState(false);
  const open = ready && !seen && !closed;

  useEffect(() => {
    if (open) markTourSeen(accountId);
  }, [open, accountId]);

  if (!open) return null;
  return <Tour root={root} onClose={() => setClosed(true)} />;
}

function Tour({ root, onClose }: { root: RefObject<HTMLElement | null>; onClose: () => void }) {
  const t = useTranslations("Session.tour");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const titleId = useId();
  const bodyId = useId();
  const next = useRef<HTMLButtonElement>(null);
  const before = useRef<Element | null>(null);

  /* مرساة افتراضية تقرأ العنصر الحيّ عند كل قياس (الزرّ قد يظهر أو يزول والمسرح يتحرّك مع الشاشة) */
  const anchor = useMemo(() => ({
    current: {
      getBoundingClientRect: () => {
        const scope = root.current;
        const element =
          scope?.querySelector<HTMLElement>(`[data-tour="${step}"]`) ??
          (step === "pause" ? scope?.querySelector<HTMLElement>('[data-tour="controls"]') : null) ??
          scope;
        if (!element) return new DOMRect();
        const rect = element.getBoundingClientRect();
        /* المسرح كبير: البطاقة تحت وسطه (داخله) لا تحت حدّه فتتدلّى على الشريط */
        return step === "stage" ? new DOMRect(rect.x, rect.y + rect.height / 2, rect.width, 0) : rect;
      },
    },
  }), [root, step]);

  const { side, offset } = PLACEMENT[step];

  return (
    <Popover.Root open modal={false} onOpenChange={(value) => { if (!value) onClose(); }}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          data-theme="dark"
          data-surface="session"
          dir={directionOf(locale)}
          side={side}
          sideOffset={offset}
          align="center"
          collisionPadding={12}
          updatePositionStrategy="always"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          /* الضغط خارجها لا يغلقها: الطالب يضغط «ابدأ» أو المسرح والجولة قائمة */
          onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            before.current = document.activeElement;
            next.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            /* يعود التركيز لزرّ كان عليه؛ لا لحقل (تركيز صندوق «اسأل» نيّة تنادي المدرّس) */
            const previous = before.current;
            if (previous instanceof HTMLButtonElement && previous.isConnected) previous.focus();
          }}
          className="bcn-tour z-50 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-line bg-surface-3 p-4 text-ink shadow-lift"
        >
          <div className="flex items-start justify-between gap-2">
            <div aria-live="polite" aria-atomic="true" className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold leading-snug text-ink">{t(`${step}.title`)}</h2>
              <p id={bodyId} className="mt-1 text-sm leading-base text-ink-2">{t(`${step}.body`)}</p>
            </div>
            <Popover.Close asChild>
              <button
                type="button"
                aria-label={t("close")}
                className="-mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:text-ink"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </Popover.Close>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-sm text-ink-2">{t("progress", { number: number(index + 1), total: number(STEPS.length) })}</p>
            {/* مقلوب لا كهرماني: الكهرماني الوحيد في الشاشة زرّ البدء (كما في تنبيه قلب الشاشة) */}
            <button
              ref={next}
              type="button"
              onClick={() => (last ? onClose() : setIndex(index + 1))}
              className="inline-flex h-11 items-center justify-center rounded-pill bg-ink px-6 text-sm font-bold text-ground"
            >
              {last ? t("done") : t("next")}
            </button>
          </div>
          <Popover.Arrow className="fill-surface-3" width={16} height={8} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
