import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { QuietLink, PrimaryButton } from "@/components/becan/kit";
import { SettingsCard, SettingsShell } from "../shell";
import { localize } from "@/i18n/localized";
import { getAllowance } from "@/lib/allowance/server";
import { formatRenewalDate, planEndsAt } from "@/lib/allowance/format";
import { requireAccount } from "@/lib/auth/session";
import { markHandled } from "@/lib/backend/backend-outage";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getPlans } from "@/lib/plans/server";
import { currentPaidPlan, formatPrice } from "@/lib/plans/view";
import { PaidPlanPanel } from "./paid-plan-panel";
import { RetryButton } from "@/components/becan/retry-button";

export async function generateMetadata({ params }: PageProps<"/[locale]/settings/subscription">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Settings.Subscription" });
  return { title: t("metadataTitle") };
}

export default async function SubscriptionPage(
  props: PageProps<"/[locale]/settings/subscription">,
) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  /* The two reads do not wait for the account (the middleware guarantees the cookie exists), so they start with it. */
  const accountRead = markHandled(requireAccount(locale, accountReturnPath("/settings/subscription", await props.searchParams)));
  const allowanceRead = markHandled(getAllowance());
  const plansRead = markHandled(getPlans());
  await accountRead;
  const [t, format, result, plans] = await Promise.all([
    getTranslations("Settings.Subscription"),
    getFormatter({ locale }),
    allowanceRead,
    plansRead,
  ]);

  if (!result.ok) {
    return (
      <SettingsShell active="subscription" title={t("title")} lede={t("lede")}>
        <SettingsCard title={t("errorTitle")}>
          <p className="mt-2 max-w-measure leading-base text-ink-2">
            {t("errorBody")}
          </p>
          <RetryButton label={t("retry")} />
        </SettingsCard>
      </SettingsShell>
    );
  }

  const allowance = result.data;
  /* What the Plan opens, and until when: only a Plan with a Term end has a date to show. Free has none. */
  const endsOn = formatRenewalDate(format, planEndsAt(allowance));
  /* Payment, renewal and cancellation are for those whose current plan has a price greater than zero only; the price comes from
     `GET /plans` by plan id, and a failure to read it means none of that appears. */
  const paid = currentPaidPlan(allowance.plan.id, plans.ok ? plans.plans : null);

  return (
    <SettingsShell active="subscription" title={t("title")} lede={t("lede")}>
      <SettingsCard>
        <p className="text-4xl leading-none font-bold tracking-tight text-ink">{localize(allowance.plan.name, locale)}</p>
        <p className="mt-3 max-w-measure leading-base text-ink-2">{t(`scope.${allowance.plan.scope}`)}</p>
        {allowance.plan.termEndsOn ? (
          <p className="mt-3 text-sm leading-base text-ink-2">{t("until", { date: endsOn })}</p>
        ) : null}
      </SettingsCard>

      {paid ? (
        <PaidPlanPanel plan={{ name: paid.name, priceLabel: formatPrice(paid.price) }} renewsOn={endsOn} />
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        {paid ? null : <PrimaryButton href="/plans">{t("upgrade")}</PrimaryButton>}
        <QuietLink href="/plans">{t("compare")}</QuietLink>
      </div>
    </SettingsShell>
  );
}
