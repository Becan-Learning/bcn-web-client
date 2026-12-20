import type { ReactNode } from "react";

/* A calm amber card for what happened to the student's payment (the project's rule: urgency is amber, never a red alarm). `alert` announces it to a screen reader. */
export function Notice({ title, children, alert = false }: { title?: string; children: ReactNode; alert?: boolean }) {
  return (
    <div role={alert ? "alert" : undefined} className="rounded-xl bg-tint-amber p-5 md:p-6">
      {title ? <h2 className="text-lg font-bold text-ink">{title}</h2> : null}
      <div className={`${title ? "mt-2 " : ""}flex flex-col items-start gap-4 leading-base text-ink-2`}>{children}</div>
    </div>
  );
}

/** A secondary action inside a notice: a text button, never the amber one. */
export const noticeActionClass = "inline-flex min-h-11 items-center rounded-pill border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2";
