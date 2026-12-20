import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowBack, LockIcon } from "@/components/becan/icons";
import { Scribbled } from "@/components/becan/kit";
import { Link } from "@/i18n/navigation";
import { StepHeading } from "./step-heading";

/* How the payment page is laid out; what it shows is decided by `page.tsx`.

   One column below `lg`, in the order the student does things: the Course step (Single course), the order summary, then the card step, so the total sits right above the card fields. From `lg` up it is two columns inside
   about 64rem: the steps on the start side, and the summary (23rem) on the end side, sticky under the header. Both orders come from one tree (grid placement), so nothing is rendered twice. */

/** The page's heading with the quiet way back to the plans above it (the Course comes with the link, so the plans page remembers it). */
export function CheckoutHeading({ backHref }: { backHref: string }) {
  const t = useTranslations("Checkout");
  return (
    <header>
      <Link href={backHref} className="-ms-2 inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-ink-2 hover:text-ink">
        <ArrowBack />
        {t("back")}
      </Link>
      <h1 className="mt-1 font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
        {t.rich("title", { word: (chunks) => <Scribbled>{chunks}</Scribbled> })}
      </h1>
    </header>
  );
}

/** The summary and the steps. `course` is the Course step's body (Single course only). */
export function CheckoutLayout({ backHref, course, summary, card }: { backHref: string; course: ReactNode | null; summary: ReactNode; card: ReactNode }) {
  const t = useTranslations("Checkout");
  return (
    <>
      <CheckoutHeading backHref={backHref} />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-x-12 lg:gap-y-10">
        {course ? (
          <section aria-labelledby="course-title" className="lg:col-start-1 lg:row-start-1">
            <StepHeading id="course-title" step={1}>{t("courseTitle")}</StepHeading>
            <div className="mt-4">{course}</div>
          </section>
        ) : null}
        <div className="lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">{summary}</div>
        <div className={`lg:col-start-1 ${course ? "lg:row-start-2" : "lg:row-start-1"}`}>{card}</div>
      </div>
    </>
  );
}

/** The card step before there is anything to pay: the Course is not chosen yet. A calm placeholder, not an alert. */
export function CardPlaceholder({ step }: { step: number | null }) {
  const t = useTranslations("Checkout");
  return (
    <section aria-labelledby="pay-title">
      <StepHeading id="pay-title" step={step}>{t("payTitle")}</StepHeading>
      <div className="mt-5 flex items-center gap-4 rounded-xl border border-dashed border-line bg-surface p-5 text-ink-2 md:p-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill border border-line text-ink-2">
          <LockIcon />
        </span>
        <p className="leading-base">{t("chooseCourseFirst")}</p>
      </div>
    </section>
  );
}

/** The page when there is no summary to show (the error card, "already covered"): the same heading and column, with the notice as the body. */
export function CheckoutFrame({ backHref, children }: { backHref: string; children: ReactNode }) {
  return (
    <>
      <CheckoutHeading backHref={backHref} />
      <div className="mt-8 max-w-[40rem]">{children}</div>
    </>
  );
}
