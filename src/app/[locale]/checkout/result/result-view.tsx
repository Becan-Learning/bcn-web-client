"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { BecanFace } from "@/components/becan/becan-face";
import { ClockIcon, InfoIcon } from "@/components/becan/icons";
import { PrimaryButton } from "@/components/becan/kit";
import { Link } from "@/i18n/navigation";
import { whatsappHref } from "@/lib/data/support";
import { checkoutHref } from "@/lib/plans/course-param";
import { noticeActionClass } from "../notice";
import { PaidCelebration } from "./paid-celebration";
import { usePaymentWatch } from "./use-payment-watch";

/* The result page's body: what became of the student's Payment, read from the backend (`usePaymentWatch`) and never from the URL. Every state says what happened and what to do, and none ever asks the student to pay again
   except a failed one, which says why it failed and leads back to the payment page, where a new attempt starts a new Payment.

   The page's `h1` is the state's own title (this view renders it, so there is no fixed "Your payment" above a card that repeats it), and the view announces each new state to a screen reader (`aria-live`).

   - paid: a celebration (`PaidCelebration`), with one amber button to the Course (or to the student's courses). An **Upgrade** says every Course is open and that the questions used carry over; it has no Course to open.
   - pending (and "we can't reach our system"): the page keeps checking; **do not pay again**.
   - failed: the reason (Moyasar's own text is shown as it came, as untrusted text) and the way back.
   - needs review: the money arrived and nothing could be opened; the team will contact the student.
   - refunded, not found (a link that is not this student's), signed out. */

const FAILURE_REASONS = ["intent_expired", "intent_not_created", "refunded", "voided"] as const;
const REVIEW_REASONS = ["already_covered", "plan_not_available", "account_removed", "plan_changed"] as const;
const known = <T extends string>(list: readonly T[], value: string | null): value is T => value !== null && (list as readonly string[]).includes(value);

/** One state of the page that is not a celebration: its own title as the `h1` (with a mark that says what kind of state it is), the words and facts in a card, and the actions together under it. */
function Frame({ title, mark, tone = "attention", children, actions }: { title: string; mark: ReactNode; tone?: "attention" | "calm"; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[40rem]">
      <div className="flex items-center gap-4">
        {mark}
        <h1 className="min-w-0 font-display text-3xl leading-tight font-bold text-ink md:text-4xl">{title}</h1>
      </div>
      <div className={`mt-6 flex flex-col gap-3 rounded-xl border p-5 leading-base text-ink-2 md:p-6 ${tone === "attention" ? "border-warmth bg-tint-amber" : "border-line bg-surface"}`}>{children}</div>
      {actions ? <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  );
}

const Tile = ({ children }: { children: ReactNode }) => (
  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-pill border border-warmth bg-tint-amber text-aubergine-base">{children}</span>
);
const info = <Tile><InfoIcon className="h-7 w-7" /></Tile>;
const waiting = <Tile><ClockIcon className="h-7 w-7" /></Tile>;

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
  const again = <button type="button" onClick={checkNow} className={noticeActionClass}>{t("checkAgain")}</button>;

  /* The live region holds the whole state, so a new title and its words are announced together. */
  return <div aria-live="polite">{stateView()}</div>;

  function stateView(): ReactNode {
    if (watched.kind === "not-found") {
      return (
        <Frame title={t("notFound.title")} mark={info} actions={<Link href="/plans" className={noticeActionClass}>{t("notFound.plans")}</Link>}>
          <p>{t("notFound.body")}</p>
        </Frame>
      );
    }
    if (watched.kind === "signed-out") {
      const next = `/checkout/result?payment=${encodeURIComponent(paymentId ?? "")}`;
      return (
        <Frame title={t("signedOut.title")} mark={info} actions={<Link href={`/sign-in?${new URLSearchParams({ next })}`} className={noticeActionClass}>{t("signedOut.signIn")}</Link>}>
          <p>{t("signedOut.body")}</p>
        </Frame>
      );
    }
    if (watched.kind === "checking") {
      return watched.unreachable ? (
        <Frame
          title={t("unreachable.title")}
          mark={waiting}
          actions={
            <>
              {stopped ? again : null}
              {paymentId ? support(paymentId) : null}
            </>
          }
        >
          <p>{t("unreachable.body")}</p>
          {stopped ? <p>{t("pending.stopped")}</p> : null}
          {paymentId ? reference(paymentId) : null}
        </Frame>
      ) : (
        /* The face blinks and winks: a calm sign that the page is working while the backend is asked. */
        <Frame title={t("checking.title")} tone="calm" mark={<BecanFace className="w-20 shrink-0" />}>
          <p>{t("checking.body")}</p>
        </Frame>
      );
    }

    const { payment } = watched;
    switch (payment.state) {
      case "paid":
        return <PaidCelebration payment={payment} />;
      case "pending":
        return (
          <Frame
            title={t("pending.title")}
            mark={waiting}
            actions={
              stopped ? (
                <>
                  {again}
                  {support(payment.id)}
                </>
              ) : undefined
            }
          >
            <p>{stopped ? t("pending.stopped") : t("pending.body")}</p>
            {reference(payment.id)}
          </Frame>
        );
      case "failed":
        return (
          <Frame title={t("failed.title")} mark={info} actions={<PrimaryButton href={checkoutHref(payment.planId, payment.courseId)}>{t("failed.back")}</PrimaryButton>}>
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
          </Frame>
        );
      case "needs_review":
        return (
          <Frame title={t("review.title")} mark={info} actions={support(payment.id)}>
            {known(REVIEW_REASONS, payment.reviewReason) ? <p>{t(`review.reasons.${payment.reviewReason}`)}</p> : null}
            <p>{t("review.body")}</p>
            {reference(payment.id)}
          </Frame>
        );
      case "refunded":
        return (
          <Frame title={t("refunded.title")} mark={info} actions={support(payment.id)}>
            <p>{t("refunded.body")}</p>
            {reference(payment.id)}
          </Frame>
        );
    }
  }
}
