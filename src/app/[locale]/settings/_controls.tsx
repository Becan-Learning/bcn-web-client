"use client";

import { useTranslations } from "next-intl";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckIcon } from "@/components/becan/icons";

/* عناصر تحكّم الإعدادات.

   **الحفظ تلقائي بإشعار خفيف** — لا زرّ «حفظ» في أسفل الصفحة. الزرّ
   يجعل الطالب مسؤولًا عن تذكّر ضغطه، ويعاقبه بضياع تعديله إن نسي.

   الإشعار حيّ (`aria-live="polite"`) فيسمعه قارئ الشاشة، ويختفي بعد
   ثانيتين ونصف — أطول من أن يُفوَّت، وأقصر من أن يبقى ضجيجًا. */

export function useSaveNotice() {
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* المؤقّت يُلغى عند التفكيك — وإلا نادى setState على مكوّن مفكَّك */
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

/** الإشعار الخفيف — يظهر بلا أن يزيح ما تحته. */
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
