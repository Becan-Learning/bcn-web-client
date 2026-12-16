"use client";

import { useTranslations } from "next-intl";
import type { SessionEndReason } from "@becan/player";
import type { Arrangement } from "./use-session-layout";

/* The end of a session without the student leaving it: an hour of silence (`idle`), or a session was opened on another device
   (`superseded`), or the server closed it (`closed`). It replaces the control bar under the stage, and the stage stays as it is;
   one amber button takes the student back to the course (pattern 8). Its surface is the bar's surface in every arrangement: the bottom bar of an upright phone, the dock on `wide` and `tablet`, and
   the column beside the Stage. */

const DOCK = "flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel py-2 pe-3 ps-5";
const BOTTOM = "flex shrink-0 flex-col gap-3 rounded-t-[1.375rem] bg-surface-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4";
const SKIN: Record<Arrangement, string> = {
  wide: DOCK,
  tablet: DOCK,
  phone: BOTTOM,
  "short-phone": BOTTOM,
  "phone-landscape": "flex min-h-0 flex-col gap-3 overflow-y-auto",
  board: "flex flex-col gap-3",
};

export function SessionEnded({ reason, arrangement, onBack }: { reason: SessionEndReason; arrangement: Arrangement; onBack: () => void }) {
  const t = useTranslations("Session");
  /* A written map: a missing or extra key in the messages stops the type check */
  const copy: Record<SessionEndReason, { title: string; hint: string }> = {
    idle: { title: t("ended.idle.title"), hint: t("ended.idle.hint") },
    superseded: { title: t("ended.superseded.title"), hint: t("ended.superseded.hint") },
    closed: { title: t("ended.closed.title"), hint: t("ended.closed.hint") },
  };
  const { title, hint } = copy[reason];
  return (
    <div className={SKIN[arrangement]}>
      {/* `alert`: the component mounts at the moment of the end, and a `status` region that mounts with its content is not announced reliably */}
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
