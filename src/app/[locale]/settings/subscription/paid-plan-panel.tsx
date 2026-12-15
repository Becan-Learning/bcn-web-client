"use client";

import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/i18n/localized";
import { GhostButton, PrimaryButton } from "@/components/becan/kit";
import { METHODS, type MethodId } from "@/lib/data/billing";

/* P4 — manage the paid subscription.

   **It appears only for someone whose current plan has a price greater than zero** (`page.tsx` decides this
   with the plan's price from `GET /plans`). And payment is a stand-in until a gateway is available, so nobody
   is on a paid plan today; the code stays to be wired to the gateway and the server then.
   Everything shown here comes through props, not from written display data: the price comes from the
   server, and the renewal date is the end of the usage cycle. The payment method and the last four
   digits are shown if they are passed (`payment`), and they have no source before the gateway.

   **Cancellation is visible, not hidden**, with a single confirmation step that states what remains for them — no
   repeated attempts to persuade and no successive offers. And after cancellation their plan stays active
   until the end of the paid period, and the date is stated explicitly. (The cancellation state here is in the
   UI only until there is a server call.)

   The confirmation panel is **inside the page, not a popup**: a popup needs focus trapping,
   and gives nothing here that a panel in place does not. And focus is moved to it so a screen
   reader reaches it as soon as it opens. */

export type PaidPlanPanelProps = {
  plan: { name: { ar: string; en: string }; priceLabel: string };
  /** The end of the current usage cycle, formatted */
  renewsOn: string;
  payment?: { method: MethodId; last4: string } | null;
};

export function PaidPlanPanel({ plan, renewsOn, payment = null }: PaidPlanPanelProps) {
  const t = useTranslations("Settings.Subscription");
  const locale = useLocale();
  const [canceled, setCanceled] = useState(false);
  const [confirming, setConfirming] = useState(false);

  /* Focus moves to the panel's title with a callback ref, not with `requestAnimationFrame`:
     the callback runs the moment the element is mounted, while rAF does not advance in a tab that is not rendered. */
  const focusConfirm = useCallback((node: HTMLHeadingElement | null) => {
    node?.focus();
  }, []);

  const name = localize(plan.name, locale);
  const method = payment ? METHODS.find((m) => m.id === payment.method) : undefined;

  return (
    <div className="mt-4 flex flex-col gap-4">
      {canceled ? (
        <section className="rounded-xl bg-tint-amber p-5 md:p-6">
          <h2 className="text-lg font-bold text-ink md:text-xl">{t("canceledTitle")}</h2>
          <p className="mt-2 max-w-measure leading-base text-ink-2">
            {t.rich("canceledBody", { plan: name, date: renewsOn, strong: (chunks) => <span className="font-semibold text-ink">{chunks}</span> })}
          </p>
          <PrimaryButton onClick={() => setCanceled(false)} className="mt-5 w-full sm:w-fit">
            {t("resume")}
          </PrimaryButton>
        </section>
      ) : null}

      <Card title={t("paidTitle")}>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-2xl font-bold text-ink">{name}</p>
          <p className="text-ink-2">{t("paidPrice", { price: plan.priceLabel })}</p>
        </div>

        <dl className="mt-4 flex flex-col gap-2 text-sm">
          <Row term={canceled ? t("endsOn") : t("renewsOn")} value={renewsOn} />
          {method && payment ? (
            <Row
              term={t("method")}
              value={
                <>
                  {method.latin ? <span dir="ltr">{localize(method.latin, locale)}</span> : localize(method.label, locale)}{" "}
                  · <span dir="ltr">•••• {payment.last4}</span>
                </>
              }
            />
          ) : null}
        </dl>

        <p className="mt-4 text-sm text-ink-2">{t("vatNote")}</p>
      </Card>

      {canceled ? null : (
        <Card title={t("cancelTitle")}>
          {confirming ? (
            <div className="mt-4">
              <h3 ref={focusConfirm} tabIndex={-1} className="text-base font-bold text-ink">
                {t("confirmTitle")}
              </h3>
              <p className="mt-3 leading-base text-ink-2">{t("activeUntil", { plan: name, date: renewsOn })}</p>

              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                <GhostButton onClick={() => setCanceled(true)}>{t("confirm")}</GhostButton>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="inline-flex min-h-11 items-center px-2 font-semibold text-ink"
                >
                  {t("keep")}
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="mt-2 max-w-measure leading-base text-ink-2">{t("cancelBody")}</p>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="mt-4 inline-flex min-h-11 items-center px-2 font-semibold text-ink underline underline-offset-4"
              >
                {t("cancel")}
              </button>
            </>
          )}
        </Card>
      )}
    </div>
  );
}

function Row({ term, value }: { term: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-2">{term}</dt>
      <dd className="text-end font-semibold text-ink">{value}</dd>
    </div>
  );
}

/* The settings card itself (`SettingsCard`) — copied here because `_shell` is a server component
   and cannot be imported from a client component. */
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5 md:p-6">
      <h2 className="text-lg font-bold text-ink md:text-xl">{title}</h2>
      {children}
    </section>
  );
}
