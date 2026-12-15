"use client";

import { useTranslations } from "next-intl";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckIcon } from "@/components/becan/icons";

/* Settings controls.

   **Saving is automatic with a light notice** — there is no "Save" button at the bottom of the page. A button
   makes the student responsible for remembering to press it, and punishes them by losing their edit if they forget.

   The notice is live (`aria-live="polite"`) so a screen reader announces it, and it disappears after
   two and a half seconds — too long to be missed, and too short to remain noise. */

export function useSaveNotice() {
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* The timer is cleared on unmount — otherwise it would call setState on an unmounted component */
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const ping = useCallback(() => {
    setSaved(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 2500);
  }, []);

  return { saved, ping };
}

/** The light notice — it appears without shifting what is below it. */
export function SaveNotice({ saved }: { saved: boolean }) {
  const t = useTranslations("Settings");
  return (
    <p
      role="status"
      aria-live="polite"
      className="flex min-h-6 items-center gap-1.5 text-sm font-semibold text-ink-2"
    >
      {saved ? (
        <>
          <CheckIcon className="h-4 w-4" />
          {t("saved")}</>
      ) : null}
    </p>
  );
}
