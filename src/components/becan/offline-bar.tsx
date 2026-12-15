"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

/* E3 — loss of connection outside the session.

   **A top bar that does not block the page**, and disappears automatically when the connection returns. The session
   has its own offline state inside it, which is why this bar lives in
   `PageShell` — the session does not use it, so it never shows two bars.

   `useSyncExternalStore`, not `useState` in an effect: the rule is enabled in
   eslint, and the server snapshot is `true`, so the bar does not appear in the first HTML and
   hydration does not break.

   Three parts in one line: what happened and why together («ما في اتصال», "no connection") · and what
   now («تكمّل الصفحة اللي قدامك، ويرجع الباقي تلقائيًا», "carry on with the page in front of you, and the rest comes back automatically"). The line is
   short on purpose: a bar that pushes the content down by 80px on mobile punishes the reader twice. */

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

const getSnapshot = () => navigator.onLine;
const getServerSnapshot = () => true;

export function OfflineBar() {
  const t = useTranslations("OfflineBar");
  const online = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  if (online) return null;

  return (
    /* sticky, not fixed: it pushes the content down instead of sitting on top of it, so it blocks nothing */
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-40 bg-tint-amber"
    >
      <div className="mx-auto flex w-full max-w-page flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-sm md:px-8 xl:px-10">
        <span className="font-semibold text-ink">{t("title")}</span>
        <span className="text-ink-2">
          {t("body")}
        </span>
      </div>
    </div>
  );
}
