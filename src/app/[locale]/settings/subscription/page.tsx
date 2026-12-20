import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { PrimaryButton } from "@/components/becan/kit";
import { SettingsCard, SettingsShell } from "../shell";
import { localize } from "@/i18n/localized";
import { getAllowance } from "@/lib/allowance/server";
import { formatPlanDate, planEndsAt } from "@/lib/allowance/format";
import { requireAccount } from "@/lib/auth/session";
import { markHandled } from "@/lib/backend/backend-outage";
import { ALL_COURSES_PLAN_ID, checkoutHref } from "@/lib/plans/course-param";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getCourse } from "@/lib/courses/server";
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
  await accountRead;
  const [t, format, result] = await Promise.all([getTranslations("Settings.Subscription"), getFormatter({ locale }), allowanceRead]);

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

  const { plan, liveAnswers } = result.data;
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  /* A Single course Plan names its Course: the name comes from the catalog, and without it the line is left out (the Plan page works without the catalog) */
  const courseRead = plan.scope === "one-course" && plan.courseId ? await getCourse(plan.courseId) : null;
  const course = courseRead?.ok ? courseRead.data : null;

  return (
    <SettingsShell active="subscription" title={t("title")} lede={t("lede")}>
      <SettingsCard>
        <p className="text-4xl leading-none font-bold tracking-tight text-ink">{localize(plan.name, locale)}</p>
        {plan.scope === "free-chapter" ? (
          <>
            {/* Free: the count of the Period, shown only when the backend says the Plan shows it (an unlimited account has no cap) */}
            {liveAnswers.countShown && liveAnswers.cap !== null && liveAnswers.left !== null ? (
              <p className="mt-3 max-w-measure leading-base text-ink-2">
                {t("liveLeft", { cap: liveAnswers.cap, capLabel: number(liveAnswers.cap), leftLabel: number(liveAnswers.left) })}
              </p>
            ) : null}
            {liveAnswers.resetsAt ? (
              <p className="mt-3 text-sm leading-base text-ink-2">{t("resetsOn", { date: formatPlanDate(format, new Date(liveAnswers.resetsAt)) })}</p>
            ) : null}
          </>
        ) : (
          <>
            {/* A paid Plan: no count and no cap, only what it covers and until when */}
            {course ? (
              <p className="mt-3 max-w-measure leading-base text-ink-2">
                {t("course")}: <bdi className="font-semibold text-ink">{localize(course.name, locale)}</bdi>
              </p>
            ) : null}
            {plan.termEndsOn ? (
              <p className="mt-3 text-sm leading-base text-ink-2">{t("validUntil")}: {formatPlanDate(format, planEndsAt(result.data))}</p>
            ) : null}
          </>
        )}
      </SettingsCard>

      {plan.scope === "free-chapter" ? (
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <PrimaryButton href="/plans">{t("plans")}</PrimaryButton>
        </div>
      ) : plan.scope === "one-course" ? (
        /* A Single course student can open every Course for the difference: the link goes to the payment page, which asks the backend for the price (no price is worked out here). */
        <div className="mt-6 flex max-w-measure flex-col items-start gap-4">
          <p className="leading-base text-ink-2">{t("upgradeHint")}</p>
          <PrimaryButton href={checkoutHref(ALL_COURSES_PLAN_ID)}>{t("upgrade")}</PrimaryButton>
        </div>
      ) : null}
    </SettingsShell>
  );
}
