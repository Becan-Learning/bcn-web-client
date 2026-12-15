"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";

/* «شارك بيكان مع زملائك» ("Share Becan with your classmates") — the secondary option on the confirmation screen.
   Outlined, not amber: amber is reserved for the single primary button.

   It uses the system share sheet where available (mostly on mobile), and
   copies the link where it is not. It never leaves the user without a
   response in either case. */

export function ShareButton({ text }: { text: string }) {
  const t = useTranslations("Request.Share");
  const locale = useLocale();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const share = async () => {
    const url = `${window.location.origin}${getPathname({ href: "/request", locale })}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: t("title"), text, url });
        return;
      } catch {
        /* The user closed the share sheet — we fall back to copying */
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setState("copied");
      window.setTimeout(() => setState("idle"), 2500);
    } catch {
      /* The browser blocked the clipboard — we show a reason that can be worked around. */
      setState("failed");
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={share}
        className="inline-flex h-14 w-full items-center justify-center rounded-pill border border-aubergine-mid px-8 text-lg font-semibold text-aubergine-base sm:w-auto"
      >
        {t("share")}</button>
      <p role="status" className="mt-2 min-h-5 text-sm text-ink-2">
        {state === "copied" ? t("copied") : state === "failed" ? t("failed") : ""}
      </p>
    </div>
  );
}
