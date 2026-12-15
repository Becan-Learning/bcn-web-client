"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import type { ExplanationLanguage } from "@/lib/session/explanation-language";

/** The Explanation language choice: before opening the session only, because it is sent with it and it decides the board's direction. */
export function LanguageChoice({
  value,
  languages,
  onChange,
}: {
  value: ExplanationLanguage;
  /** What the Chapter alone offers: no choice that cannot be opened */
  languages: readonly ExplanationLanguage[];
  onChange: (v: ExplanationLanguage) => void;
}) {
  const t = useTranslations("Session");
  const labelId = useId();
  const options = [
    { id: "Arabic", label: t("languageOptions.ar"), lang: "ar", dir: "rtl" },
    { id: "English", label: t("languageOptions.en"), lang: "en", dir: "ltr" },
  ] as const;
  const offered = options.filter((o) => languages.includes(o.id));

  return (
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <p id={labelId} className="text-sm text-ink-2">
        {t("explanationLanguage")}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex items-center gap-0.5 rounded-pill bg-surface p-0.5"
      >
        {offered.map((o) => {
          const on = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              lang={o.lang}
              dir={o.dir}
              onClick={() => onChange(o.id)}
              className={`inline-flex h-11 items-center rounded-pill px-4 text-sm font-semibold transition-colors md:h-8 ${
                on ? "bg-ink text-ground" : "text-ink-2 hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

