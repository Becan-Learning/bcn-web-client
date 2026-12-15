"use client";

import { useTranslations } from "next-intl";
import { reloadPage } from "@/lib/session/reload-page";

/* What the student sees when code that loads after the page failed to load (`lib/session/late-load.ts`): the existing connection-failed message and a button that reloads the page.
   The page is reloaded only by that click, never by itself in the middle of a Session. The button reuses «حاول مرة ثانية» (Try again), the label the front door shows for the same reload. */
export function LateLoadFailed({ className = "" }: { className?: string }) {
  const t = useTranslations("Session");
  return (
    <span className={`flex flex-wrap items-center gap-3 ${className}`}>
      <span role="alert" className="min-w-0 leading-base text-ink-2">{t("connectionFailed")}</span>
      <button
        type="button"
        onClick={reloadPage}
        className="min-h-11 rounded-pill border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-2"
      >
        {t("retry")}
      </button>
    </span>
  );
}
