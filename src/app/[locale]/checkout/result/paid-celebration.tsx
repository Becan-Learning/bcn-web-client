"use client";

import { useTranslations } from "next-intl";
import { BecanFace } from "@/components/becan/becan-face";
import { PrimaryButton } from "@/components/becan/kit";
import { TypedHeadline } from "@/components/becan/typed-headline";
import { Link } from "@/i18n/navigation";
import { useAccount } from "@/lib/auth/client";
import type { CheckoutPayment } from "@/lib/checkout/schema";
import { formatPrice } from "@/lib/plans/view";
import { Confetti } from "./confetti";
import { useCourseName } from "./use-course-name";

/* The paid result: a celebration. It is the one screen of the product that congratulates the student, by the owner's decision of 2026-12-20 (it overrides the "no praise" pattern for this screen alone; still no emoji).
   The pieces are the brand's own: the face (with its graduation cap, here only) beside the typed headline, a one-time confetti burst in the palette's colours, a small receipt, and **one** amber button.

   What it says depends on what was bought: Single course names the Course when it can be read (fetched in the browser once the Payment is paid, never waited for), All courses and an Upgrade say every course is open. The student's
   first name greets them when the account is known. */

const planOf = (payment: CheckoutPayment) => (payment.kind === "upgrade" ? "upgrade" : payment.courseId ? "single" : "all");

export function PaidCelebration({ payment }: { payment: CheckoutPayment }) {
  const t = useTranslations("Checkout.result");
  const { account } = useAccount();
  const plan = planOf(payment);
  const courseName = useCourseName(payment.courseId);
  const firstName = account?.name.trim().split(/\s+/)[0] ?? "";
  const key = plan === "single" ? "single" : plan === "upgrade" ? "upgrade" : "all";
  const [prefix, word, suffix] = t.markup(`paid.${key}.title`, { word: (chunks) => `\0${chunks}\0` }).split("\0");
  const body = plan === "single" ? (courseName ? t("paid.single.body", { course: courseName }) : t("paid.single.bodyPlain")) : t(`paid.${key}.body`);
  const planName = plan === "single" ? t("paid.receipt.plans.oneCourse") : plan === "upgrade" ? t("paid.receipt.plans.upgrade") : t("paid.receipt.plans.allCourses");

  const receipt: { label: string; value: string }[] = [
    { label: t("paid.receipt.plan"), value: planName },
    ...(courseName ? [{ label: t("paid.receipt.course"), value: courseName }] : []),
    { label: t("paid.receipt.amount"), value: t("paid.receipt.money", { amount: formatPrice(payment.totalHalalas / 100) }) },
    { label: t("paid.receipt.until"), value: t("paid.receipt.untilValue") },
    { label: t("paid.receipt.confirmation"), value: t("paid.receipt.confirmationValue") },
  ];

  return (
    <div className="relative overflow-x-clip pb-2">
      <Confetti />

      <p className="text-sm font-semibold text-ink-2">{firstName ? t("paid.greeting", { name: firstName }) : t("paid.greetingPlain")}</p>

      <div className="mt-3 flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-7">
        <BecanFace capped className="w-28 shrink-0 md:w-36" />
        <TypedHeadline size="result" prefix={prefix.trimEnd()} word={word} suffix={suffix} className="mt-0" />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-12">
        <div>
          <p className="max-w-measure text-lg leading-relaxed text-ink-2">{body}</p>
          <div className="mt-8 flex flex-col items-start gap-3">
            <PrimaryButton href={payment.courseId ? `/c/${payment.courseId}` : "/home"} className="w-full sm:w-auto">
              {t(`paid.${key}.action`)}
            </PrimaryButton>
            <Link href="/settings/subscription" className="inline-flex min-h-11 items-center font-semibold text-ink-2 underline underline-offset-4 hover:text-ink">
              {t("paid.planPage")}
            </Link>
          </div>
        </div>

        <section aria-labelledby="receipt-title" className="rounded-xl border border-line bg-surface p-5 shadow-soft md:p-6">
          <h2 id="receipt-title" className="text-sm font-semibold text-ink-2">{t("paid.receipt.title")}</h2>
          <dl className="mt-3 divide-y divide-line">
            {receipt.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-ink-2">{row.label}</dt>
                <dd className="text-end font-semibold text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-ink-2">
            {t("referenceLabel")}: <span dir="ltr" className="break-all">{payment.id}</span>
          </p>
        </section>
      </div>
    </div>
  );
}
