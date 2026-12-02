"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { RotateIcon } from "@/components/becan/icons";
import type { ExplanationLanguage } from "./explanation-language";

/* ————— تنبيه قلب الشاشة —————
   نافذة تظهر مرة واحدة قبل البدء وعلى جوال مقلوب على جنبه وحده (المسرح رأسي، ADR 0015) — `landscape-phone:`
   تُخفيها فور إعادته رأسيًا بلا جافاسكربت ولا مستمع أحداث. الإغلاق حالة في الشاشة
   (لا هنا) كي تبدأ فقاعة الدعم عدّها بعد زوال ما يغطّيها. */

export function RotateNotice({
  open,
  onDismiss,
}: {
  open: boolean;
  onDismiss: () => void;
}) {
  const t = useTranslations("Session");
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 hidden items-center justify-center p-6 landscape-phone:flex">
      {/* الخلفية خارج ترتيب التبويب — «تمام» يؤدّي الإغلاق نفسه */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("close")}
        onClick={onDismiss}
        className="absolute inset-0 bg-ground/85 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("rotate")}
        className="relative w-full max-w-xs rounded-xl border border-line bg-surface-3 p-6 text-center shadow-lift"
      >
        <RotateIcon spinning className="mx-auto h-12 w-12 text-ink-2" />
        <p className="mt-4 text-xl font-bold text-ink">{t("rotate")}</p>
        <p className="mx-auto mt-2 max-w-[22ch] text-sm leading-base text-ink-2">
          {t("rotateHint")}
        </p>
        {/* مقلوب لا كهرماني — الكهرماني الوحيد في الشاشة زرّ البدء */}
        <button
          type="button"
          onClick={onDismiss}
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-pill bg-ink px-5 text-sm font-bold text-ground"
        >
          {t("okay")}
        </button>
      </div>
    </div>
  );
}

/** اختيار لغة الشرح — قبل فتح الحصة وحده، لأنها تُرسل معها وتُحدّد اتجاه السبورة. */
export function LanguageChoice({
  value,
  onChange,
}: {
  value: ExplanationLanguage;
  onChange: (v: ExplanationLanguage) => void;
}) {
  const t = useTranslations("Session");
  const labelId = useId();
  const options = [
    { id: "Arabic", label: t("languageOptions.ar"), lang: "ar", dir: "rtl" },
    { id: "English", label: t("languageOptions.en"), lang: "en", dir: "ltr" },
  ] as const;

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
        {options.map((o) => {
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

