"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { parseNumber, type CheckpointView, type Lang } from "@becan/player";
import { directionOf } from "@/i18n/direction";
import { PRIMARY, SECONDARY } from "./session-controls";

/** The comprehension question's choice buttons. `badges`: the answer panel on mobile, each choice at the line's width with its letter in a box as on the board. */
export function ChoiceButtons({
  lang,
  checkpoint,
  onChoose,
  badges = false,
}: {
  lang: Lang;
  checkpoint: CheckpointView;
  onChoose: (key: string) => void;
  badges?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={checkpoint.question}
      lang={lang}
      dir={directionOf(lang)}
      className={badges ? "flex flex-col gap-2 short-phone:gap-1.5" : "flex flex-wrap gap-2"}
    >
      {checkpoint.choices.map((choice) => (
        <button
          key={choice.key}
          type="button"
          disabled={checkpoint.disabled.includes(choice.key)}
          onClick={() => onChoose(choice.key)}
          className={
            badges
              ? "flex min-h-[3.25rem] short-phone:min-h-11 w-full items-center gap-3 rounded-[0.875rem] border border-line bg-panel py-1.5 pe-3.5 ps-2 text-start text-[0.9375rem] leading-snug text-ink transition-colors hover:bg-surface disabled:opacity-50"
              : `${SECONDARY} text-start disabled:opacity-50`
          }
        >
          {badges ? (
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.625rem] bg-surface-3 text-sm font-bold">
              {choice.key.toUpperCase()}
            </span>
          ) : null}
          {choice.text}
        </button>
      ))}
    </div>
  );
}

/** The comprehension question's number field (ADR 0005): its label and unit come from the lesson in the Explanation language, and the number is always Latin. */
export function NumberAnswer({
  lang,
  checkpoint,
  onAnswer,
  primary,
}: {
  lang: Lang;
  checkpoint: CheckpointView;
  onAnswer: (value: number, text: string) => void;
  /** «أجب» (Answer) is amber unless «كمّل» (Continue) is in the bar (an open discussion over the question) or there is a spoken question */
  primary: boolean;
}) {
  const t = useTranslations("Session");
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const dir = directionOf(lang);
  const { label, unit } = checkpoint.field ?? { label: "", unit: "" };

  return (
    <form
      noValidate
      className="flex w-full min-w-0 max-w-lg flex-wrap items-center gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const value = parseNumber(text);
        if (value === null) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        onAnswer(value, text);
      }}
    >
      <label lang={lang} dir={dir} className="flex min-w-0 flex-1 items-center gap-2 text-ink">
        <span className="shrink-0">{label}</span>
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(false);
          }}
          inputMode="decimal"
          autoComplete="off"
          dir="ltr"
          aria-invalid={invalid}
          aria-describedby={invalid ? "number-answer-error" : undefined}
          className="h-12 min-w-0 flex-1 rounded-lg border border-line bg-ground px-3 text-ink aria-[invalid=true]:border-error"
        />
        {unit ? <span className="shrink-0 text-ink-2">{unit}</span> : null}
      </label>
      <button type="submit" className={primary ? PRIMARY : SECONDARY}>{t("answer")}</button>
      {invalid ? (
        <p id="number-answer-error" role="alert" className="basis-full text-sm text-ink-2">{t("numberInvalid")}</p>
      ) : null}
    </form>
  );
}

/** The number field is remounted with every new attempt (the second attempt with an empty field) */
export const numberKey = (checkpoint: CheckpointView) => `number-${checkpoint.attempt}`;

/** Is the number field drawn? (a numeric question with a defined field) */
export const asksNumber = (checkpoint: CheckpointView) => checkpoint.type === "number" && checkpoint.field !== null;

