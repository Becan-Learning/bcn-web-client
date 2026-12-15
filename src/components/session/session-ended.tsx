"use client";

import { useTranslations } from "next-intl";
import type { SessionEndReason } from "@becan/player";

/* The end of a session without the student leaving it: an hour of silence (`idle`), or a session was opened on another device
   (`superseded`), or the server closed it (`closed`). It replaces the control bar under the stage, and the stage stays as it is;
   one amber button takes the student back to the course (pattern 8). Its surface is the bar's surface in every arrangement: the bottom sheet on `compact`, the surface at the stage's width on
   `wide`, and the full-screen board column. */

const SKIN =
  "flex gap-3 compact:shrink-0 compact:flex-col compact:rounded-t-[1.375rem] compact:bg-surface-2 compact:px-5 compact:pt-5 compact:pb-[max(1.25rem,env(safe-area-inset-bottom))] wide:flex-wrap wide:items-center wide:rounded-xl wide:border wide:border-line wide:bg-panel wide:py-4 wide:pe-3 wide:ps-5 board:flex-col";

export function SessionEnded({ reason, onBack }: { reason: SessionEndReason; onBack: () => void }) {
  const t = useTranslations("Session");
  /* A written map: a missing or extra key in the messages stops the type check */
  const copy: Record<SessionEndReason, { title: string; hint: string }> = {
    /* The core ends with `time_up` only after a `grant_spent` heartbeat reply, which the backend no longer sends (ADR 0021): the copy of `closed` stands in so the map stays total */
    time_up: { title: t("ended.closed.title"), hint: t("ended.closed.hint") },
    idle: { title: t("ended.idle.title"), hint: t("ended.idle.hint") },
    superseded: { title: t("ended.superseded.title"), hint: t("ended.superseded.hint") },
    closed: { title: t("ended.closed.title"), hint: t("ended.closed.hint") },
  };
  const { title, hint } = copy[reason];
  return (
    <div className={SKIN}>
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
