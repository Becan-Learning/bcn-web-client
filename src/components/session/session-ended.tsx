"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { SessionEndReason } from "@becan/player";

/* نهاية الحصة بغير أن يتركها الطالب: انتهى الوقت، أو سكتت ساعة (`idle`)، أو فُتحت حصة على جهاز آخر
   (`superseded`)، أو أغلقها الخادم (`closed`). تحلّ محلّ شريط التحكّم أسفل المسرح، والمسرح يبقى كما هو؛
   زرّ واحد كهرماني يعيده إلى المقرر (النمط ٨). */

export function SessionEnded({ reason, onBack }: { reason: SessionEndReason; onBack: () => void }) {
  const t = useTranslations("Session");
  /* خريطة مكتوبة: مفتاحٌ ناقص أو زائد في الرسائل يوقف فحص الأنواع */
  const copy: Record<SessionEndReason, { title: string; hint: string }> = {
    time_up: { title: t("ended.time_up.title"), hint: t("ended.time_up.hint") },
    idle: { title: t("ended.idle.title"), hint: t("ended.idle.hint") },
    superseded: { title: t("ended.superseded.title"), hint: t("ended.superseded.hint") },
    closed: { title: t("ended.closed.title"), hint: t("ended.closed.hint") },
  };
  const { title, hint } = copy[reason];
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line bg-surface px-3 py-3 md:px-4">
      {/* `alert`: المكوّن يُركَّب لحظة النهاية، ومنطقة `status` تُركَّب بمحتواها لا تُعلَن بثقة */}
      <div role="alert" className="min-w-0 flex-1">
        <p className="font-bold text-ink">{title}</p>
        <p className="mt-1 text-sm leading-base text-ink-2">{hint}</p>
      </div>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-12 items-center justify-center rounded-pill bg-pressable px-6 font-semibold text-on-pressable"
      >
        {t("backCourse")}
      </button>
    </div>
  );
}

/** تحت هذا العدد من الثواني يظهر الباقي من الحصة: قبله لا يهمّ الطالب، وبعده يحتاج أن يعرف. */
export const TIME_LEFT_NOTE_SECONDS = 5 * 60;

/** الباقي من الحصة، بالدقائق صعودًا، في آخر خمس دقائق فقط. من آخر نبضة فلا يُحسب كل ثانية. */
export function TimeLeftNote({ secondsLeft, className }: { secondsLeft: number | null; className?: string }) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const shown = secondsLeft !== null && secondsLeft > 0 && secondsLeft <= TIME_LEFT_NOTE_SECONDS;
  const minutes = shown ? Math.ceil(secondsLeft / 60) : 0;
  /* المكان محجوز دائمًا فلا يتحرّك المسرح حين يظهر السطر */
  return (
    <p className={`min-h-5 ${className ?? ""}`}>
      {shown ? t("sessionTimeLeft", { count: minutes, countLabel: format.number(minutes, { numberingSystem: "latn" }) }) : null}
    </p>
  );
}
