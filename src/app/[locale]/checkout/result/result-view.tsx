"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon } from "@/components/becan/icons";
import { PrimaryButton } from "@/components/becan/kit";
import { Link } from "@/i18n/navigation";
import { whatsappHref } from "@/lib/data/support";
import { checkoutHref } from "@/lib/plans/course-param";
import { formatPrice } from "@/lib/plans/view";
import type { CheckoutPayment } from "@/lib/checkout/schema";
import { Notice, noticeActionClass } from "../notice";
import { usePaymentWatch } from "./use-payment-watch";

/* The result page's body: what became of the student's Payment, read from the backend (`usePaymentWatch`) and never from the URL. Every state says what happened and what to do, and none ever asks the student to pay again
   except a failed one, which says why it failed and leads back to the payment page, where a new attempt starts a new Payment.

   - paid: the plan is open; one amber button to the Course (or to the student's courses). An **Upgrade** says what the student holds now (every Course) and that the questions used carry over; it has no Course to open.
   - pending (and "we can't reach our system"): the page keeps checking; **do not pay again**.
   - failed: the reason (Moyasar's own text is shown as it came, as untrusted text) and the way back.
   - needs review: the money arrived and nothing could be opened; the team will contact the student.
   - refunded, not found (a link that is not this student's), signed out. */

const FAILURE_REASONS = ["intent_expired", "intent_not_created", "refunded", "voided"] as const;
const REVIEW_REASONS = ["already_covered", "plan_not_available", "account_removed", "plan_changed"] as const;
const known = <T extends string>(list: readonly T[], value: string | null): value is T => value !== null && (list as readonly string[]).includes(value);

export function ResultView({ paymentId }: { paymentId: string | null }) {
  const t = useTranslations("Checkout.result");
  const { watched, stopped, checkNow } = usePaymentWatch(paymentId);

  const reference = (id: string) => (
    <p className="text-sm text-ink-2">
      {t("referenceLabel")}: <span dir="ltr" className="font-semibold break-all text-ink">{id}</span>
    </p>
  );
  const support = (id: string) => (
    <a href={whatsappHref(t("supportMessage", { reference: id }))} target="_blank" rel="noopener noreferrer" className={noticeActionClass}>
      {t("support")}
    </a>
  );

  if (watched.kind === "not-found") {
    return (
      <Notice title={t("notFound.title")} alert>
        <p>{t("notFound.body")}</p>
        <Link href="/plans" className={noticeActionClass}>{t("notFound.plans")}</Link>
      </Notice>
    );
  }
  if (watched.kind === "signed-out") {
    const next = `/checkout/result?payment=${encodeURIComponent(paymentId ?? "")}`;
    return (
      <Notice title={t("signedOut.title")} alert>
        <p>{t("signedOut.body")}</p>
        <Link href={`/sign-in?${new URLSearchParams({ next })}`} className={noticeActionClass}>{t("signedOut.signIn")}</Link>
      </Notice>
    );
  }
  if (watched.kind === "checking") {
    return watched.unreachable ? (
      <Notice title={t("unreachable.title")}>
        <p>{t("unreachable.body")}</p>
        {paymentId ? reference(paymentId) : null}
        {stopped ? <p>{t("pending.stopped")}</p> : null}
        {stopped ? <button type="button" onClick={checkNow} className={noticeActionClass}>{t("checkAgain")}</button> : null}
        {paymentId ? support(paymentId) : null}
      </Notice>
    ) : (
      <Notice title={t("checking.title")}>
        <p>{t("checking.body")}</p>
      </Notice>
    );
  }

  const { payment } = watched;
  switch (payment.state) {
    case "paid":
      return <Paid payment={payment} />;
    case "pending":
      return (
        <Notice title={t("pending.title")}>
          <p>{stopped ? t("pending.stopped") : t("pending.body")}</p>
          {reference(payment.id)}
          {stopped ? <button type="button" onClick={checkNow} className={noticeActionClass}>{t("checkAgain")}</button> : null}
          {stopped ? support(payment.id) : null}
        </Notice>
      );
    case "failed":
      return (
        <Notice title={t("failed.title")} alert>
          <p>{t("failed.body")}</p>
          {payment.failureReason ? (
            <p>
              {t.rich("failed.reason", {
                reason: () =>
                  known(FAILURE_REASONS, payment.failureReason) ? (
                    t(`failed.reasons.${payment.failureReason}`)
                  ) : (
                    /* The bank's own text, in its own direction */
                    <bdi dir="auto" className="font-semibold text-ink">{payment.failureReason}</bdi>
                  ),
              })}
            </p>
          ) : null}
          {reference(payment.id)}
          <PrimaryButton href={checkoutHref(payment.planId, payment.courseId)}>{t("failed.back")}</PrimaryButton>
        </Notice>
      );
    case "needs_review":
      return (
        <Notice title={t("review.title")}>
          {known(REVIEW_REASONS, payment.reviewReason) ? <p>{t(`review.reasons.${payment.reviewReason}`)}</p> : null}
          <p>{t("review.body")}</p>
          {reference(payment.id)}
          {support(payment.id)}
        </Notice>
      );
    case "refunded":
      return (
        <Notice title={t("refunded.title")}>
          <p>{t("refunded.body")}</p>
          {reference(payment.id)}
          {support(payment.id)}
        </Notice>
      );
  }
}

function Paid({ payment }: { payment: CheckoutPayment }): ReactNode {
  const t = useTranslations("Checkout.result");
  const upgraded = payment.kind === "upgrade";
  return (
    <div className="rounded-xl bg-tint-walnut p-5 md:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
        <CheckIcon className="h-6 w-6 shrink-0" />
        {t(upgraded ? "paid.upgradeTitle" : "paid.title")}
      </h2>
      <p className="mt-2 leading-base text-ink-2">{t(upgraded ? "paid.upgradeBody" : "paid.body", { amount: formatPrice(payment.totalHalalas / 100) })}</p>
      <div className="mt-6">
        <PrimaryButton href={payment.courseId ? `/c/${payment.courseId}` : "/home"}>
          {payment.courseId ? t("paid.openCourse") : t("paid.openHome")}
        </PrimaryButton>
      </div>
    </div>
  );
}
