"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { SessionEndReason } from "@becan/player";

/* نهاية الحصة بغير أن يتركها الطالب: انتهى الوقت، أو سكتت ساعة (`idle`)، أو فُتحت حصة على جهاز آخر
   (`superseded`)، أو أغلقها الخادم (`closed`). تحلّ محلّ شريط التحكّم أسفل المسرح، والمسرح يبقى كما هو؛
   زرّ واحد كهرماني يعيده إلى المقرر (النمط ٨). */

export function SessionEnded({ reason, onBack }: { reason: SessionEndReason; onBack: () => void }) {
  const t = useTranslations("Session");
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line bg-surface px-3 py-3 md:px-4">
      <div role="status" className="min-w-0 flex-1">
        <p className="font-bold text-ink">{t(`ended.${reason}.title`)}</p>
        <p className="mt-1 text-sm leading-base text-ink-2">{t(`ended.${reason}.hint`)}</p>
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
  if (secondsLeft === null || secondsLeft <= 0 || secondsLeft > TIME_LEFT_NOTE_SECONDS) return null;
  const minutes = Math.ceil(secondsLeft / 60);
  return (
    <p className={className}>
      {t("sessionTimeLeft", { count: minutes, countLabel: format.number(minutes, { numberingSystem: "latn" }) })}
    </p>
  );
}
