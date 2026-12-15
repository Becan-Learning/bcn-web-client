"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/i18n/localized";
import { FieldLabel, SelectField } from "@/components/becan/kit";
import { CheckIcon, WhatsappIcon } from "@/components/becan/icons";
import { BANK_DETAILS, groupIban, whatsappHref } from "@/lib/data/support";

/* The payment page's interactive part: the Course choice (Single course only), the three steps, the bank rows with their copy buttons
   and the WhatsApp button. The Plan and the amount above it are drawn on the server (`page.tsx`).

   The bank details and the WhatsApp button exist only once a Course is chosen when the Plan needs one: the message names it, and a
   student who sends a receipt with no Course leaves staff guessing which one to open. */

export type CourseOption = { id: string; name: string; code: string; institution: string };

type CopyState = { key: string; ok: boolean } | null;
const CONFIRMATION_MS = 2500;

export function PaymentPanel({
  planName,
  amount,
  needsCourse,
  courses,
  initialCourseId,
  email,
}: {
  planName: string;
  /** The price with its currency, as the page shows it */
  amount: string;
  needsCourse: boolean;
  courses: CourseOption[];
  initialCourseId: string | null;
  email: string;
}) {
  const t = useTranslations("Checkout");
  const locale = useLocale();
  const uid = useId();
  const [courseId, setCourseId] = useState(initialCourseId ?? "");
  const [copy, setCopy] = useState<CopyState>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const course = courses.find((option) => option.id === courseId) ?? null;
  const ready = !needsCourse || course !== null;

  const copyValue = async (key: string, value: string) => {
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* No clipboard (an insecure origin, or the browser refused): say so on the row, never confirm a copy that did not happen. */
      ok = false;
    }
    setCopy({ key, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopy(null), CONFIRMATION_MS);
  };

  const message = needsCourse && course
    ? t("whatsappMessageSingle", { plan: planName, course: `${course.name} (${course.code})`, email })
    : t("whatsappMessageAll", { plan: planName, email });

  const rows = [
    { key: "bankName", label: t("bankName"), value: localize(BANK_DETAILS.bankName, locale), shown: localize(BANK_DETAILS.bankName, locale), latin: false },
    { key: "accountHolder", label: t("accountHolder"), value: localize(BANK_DETAILS.accountHolder, locale), shown: localize(BANK_DETAILS.accountHolder, locale), latin: false },
    { key: "iban", label: t("iban"), value: BANK_DETAILS.iban, shown: groupIban(BANK_DETAILS.iban), latin: true },
    { key: "accountNumber", label: t("accountNumber"), value: BANK_DETAILS.accountNumber, shown: BANK_DETAILS.accountNumber, latin: true },
  ];

  return (
    <>
      {/* The Course: required for Single course, preselected when the student came from a locked Chapter */}
      {needsCourse ? (
        <div className="mt-8">
          {courses.length > 0 ? (
            <>
              <FieldLabel htmlFor={`${uid}-course`} hint={t("courseHint")}>{t("courseLabel")}</FieldLabel>
              <SelectField id={`${uid}-course`} name="course" required value={courseId} onChange={(event) => setCourseId(event.target.value)}>
                <option value="">{t("coursePlaceholder")}</option>
                {courses.map((option) => (
                  <option key={option.id} value={option.id}>{`${option.name} · ${option.institution}`}</option>
                ))}
              </SelectField>
            </>
          ) : (
            <p className="rounded-xl bg-tint-amber p-5 leading-base text-ink-2">{t("noCourses")}</p>
          )}
        </div>
      ) : null}

      {/* Three steps, plainly numbered. No promise of how long activation takes. */}
      <section aria-labelledby={`${uid}-steps`} className="mt-10">
        <h2 id={`${uid}-steps`} className="text-lg font-bold text-ink">{t("stepsTitle")}</h2>
        <ol role="list" aria-labelledby={`${uid}-steps`} className="mt-4 flex flex-col gap-3">
          {(["step1", "step2", "step3"] as const).map((step, index) => (
            <li key={step} className="flex items-start gap-3">
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-pill bg-aubergine-tint font-bold text-aubergine-base">
                {index + 1}
              </span>
              <p className="pt-0.5 leading-base text-ink">{t(step, { amount })}</p>
            </li>
          ))}
        </ol>
      </section>

      {ready ? (
        <>
          <section aria-labelledby={`${uid}-bank`} className="mt-10">
            <h2 id={`${uid}-bank`} className="text-lg font-bold text-ink">{t("bankTitle")}</h2>
            <ul role="list" className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
              {rows.map((row) => {
                const state = copy?.key === row.key ? copy : null;
                return (
                  <li key={row.key} className="p-4">
                    <div className="flex min-h-6 items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-ink-2">{row.label}</p>
                      {/* The confirmation lives on the row and is announced: the region exists before its text changes. */}
                      <span role="status" className="inline-flex items-center gap-1 text-sm font-semibold text-ink">
                        {state ? (
                          state.ok ? (
                            <>
                              <CheckIcon className="h-4 w-4" />
                              {t("copied")}
                            </>
                          ) : (
                            t("copyFailed")
                          )
                        ) : null}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      {/* An IBAN and an account number are always left to right; a name takes its own direction (a Latin company name inside the Arabic page). */}
                      <p
                        className={`min-w-0 text-lg font-semibold break-words text-ink ${row.latin ? "tabular-nums" : ""}`}
                        dir={row.latin ? "ltr" : "auto"}
                      >
                        {row.shown}
                      </p>
                      <button
                        type="button"
                        onClick={() => void copyValue(row.key, row.value)}
                        aria-label={t("copyValue", { label: row.label })}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill border border-aubergine-mid px-5 text-sm font-semibold text-aubergine-base"
                      >
                        {t("copy")}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* The page's one primary button. An external link, so not `PrimaryButton` (which goes through the localized `Link`). */}
          <div className="mt-10">
            <a
              href={whatsappHref(message)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-pill bg-pressable px-8 text-lg font-semibold text-on-pressable transition-transform duration-200 hover:-translate-y-1 hover:shadow-lift"
            >
              <WhatsappIcon className="h-6 w-6" />
              {t("whatsapp")}
            </a>
            <p className="mt-3 text-sm leading-base text-ink-2">
              {t.rich("whatsappHint", {
                withCourse: needsCourse ? "yes" : "no",
                address: email,
                email: (chunks) => <span dir="ltr" className="font-semibold break-all text-ink">{chunks}</span>,
              })}
            </p>
          </div>
        </>
      ) : courses.length > 0 ? (
        <p className="mt-10 rounded-xl border border-line bg-surface p-5 leading-base text-ink-2">{t("chooseCourseFirst")}</p>
      ) : null}
    </>
  );
}
