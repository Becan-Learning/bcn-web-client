"use client";

import { useFormatter, useTranslations } from "next-intl";
import { CloseIcon } from "@/components/becan/icons";
import { Link } from "@/i18n/navigation";
import { formatPlanDate } from "@/lib/allowance/format";
import { whatsappHref } from "@/lib/data/support";
import { plansHref } from "@/lib/plans/course-param";
import type { LiveAnswerNotice as Notice } from "@/lib/session/live-answer-notice";

/* The line under the question box (rules: `lib/session/live-answer-notice.ts`): a Free student's count for the Period, a paid student's one warning with no number, and the
   reason at the cap with its way forward (the plans page for Free, WhatsApp customer service for paid). The region is always drawn and empty when there is nothing to say, so
   a change is announced. The buttons are outlined: «كمّل» (Continue) is the panel's amber one. */

const ACTION =
  "inline-flex min-h-11 items-center justify-center rounded-pill border border-line bg-surface px-5 text-sm font-semibold text-ink hover:bg-surface-2";

export function LiveAnswerNotice({
  notice,
  courseId,
  resetsAt,
  onDismiss,
}: {
  notice: Notice;
  /** The Course on screen: the plans page remembers it (`/plans?course=…`) */
  courseId: string;
  /** When a Free count starts again (the Allowance's `resetsAt`); null when the Allowance could not be read or the Plan has no reset */
  resetsAt: string | null;
  onDismiss: () => void;
}) {
  const t = useTranslations("Session.ask.notice");
  const format = useFormatter();
  const date = resetsAt ? formatPlanDate(format, new Date(resetsAt)) : null;

  return (
    <div role="status" className="empty:hidden">
      {notice.kind === "count" ? (
        <p className="text-center text-sm text-ink-2">{t("count", { count: notice.left, countLabel: format.number(notice.left, { numberingSystem: "latn" }) })}</p>
      ) : notice.kind === "warning" ? (
        <div className="flex items-center gap-1 ps-1">
          <p className="min-w-0 flex-1 text-sm leading-snug text-ink-2">{t("warning")}</p>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t("dismiss")}
            title={t("dismiss")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:text-ink"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      ) : notice.kind === "cap" ? (
        <div className="flex flex-col items-center gap-2.5 text-center">
          <p className="text-sm leading-snug text-ink-2">
            {notice.plan === "free" ? (date ? t("capFreeUntil", { date }) : t("capFree")) : t("capPaid")}
          </p>
          {notice.plan === "free" ? (
            <Link href={plansHref(courseId)} className={ACTION}>{t("plans")}</Link>
          ) : (
            <a href={whatsappHref(t("supportContext"))} target="_blank" rel="noopener noreferrer" className={ACTION}>{t("support")}</a>
          )}
        </div>
      ) : null}
    </div>
  );
}
