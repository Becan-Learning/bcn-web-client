import type { ReactNode } from "react";
import { InfoIcon } from "@/components/becan/icons";

/* A calm amber card for what happened to the student's payment (the project's rule: urgency is amber, never a red alarm). The icon and the title say what kind of message it is before the text is read;
   the actions sit together under the text. `alert` announces it to a screen reader. */
export function Notice({ title, children, actions, alert = false }: { title?: string; children: ReactNode; actions?: ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? "alert" : undefined} className="flex items-start gap-4 rounded-xl border border-warmth bg-tint-amber p-5 text-ink md:p-6">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-surface text-aubergine-base">
        <InfoIcon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        {title ? <h2 className="text-lg leading-snug font-bold text-ink">{title}</h2> : null}
        <div className={`${title ? "mt-2 " : ""}flex flex-col gap-3 leading-base text-ink-2`}>{children}</div>
        {actions ? <div className="mt-5 flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
    </div>
  );
}

/** A secondary action inside a notice: an outlined pill, never the amber one. */
export const noticeActionClass = "inline-flex min-h-11 items-center justify-center rounded-pill border border-aubergine-deep bg-surface px-5 font-semibold text-ink hover:bg-surface-2";
