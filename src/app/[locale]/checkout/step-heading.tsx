import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

/* The heading of one step of the payment page. With a number (Single course: "1 Your course", "2 Card details") the student sees where they stand; without one (All courses and an Upgrade have the card step alone) it is
   just the heading. The badge is decoration: a screen reader gets "Step 1" in front of the title. */
export function StepHeading({ id, step, children }: { id: string; step: number | null; children: ReactNode }) {
  const t = useTranslations("Checkout");
  return (
    <h2 id={id} className="flex items-center gap-3 font-display text-2xl leading-snug font-bold text-ink">
      {step !== null ? (
        <>
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-pill bg-aubergine-base text-base font-bold text-on-dominant">{step}</span>
          <span className="sr-only">{t("step", { n: step })}: </span>
        </>
      ) : null}
      {children}
    </h2>
  );
}
