import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { getPlans } from "@/lib/plans/server";
import { coursesLabel, minutesLabel } from "@/lib/plans/labels";
import { planById } from "@/lib/plans/view";
import { RetryButton } from "@/components/becan/retry-button";
import { CheckoutForm } from "./checkout-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Checkout" });
  return { title: t("metadataTitle") };
}

/* P2 — payment.

   One narrow column, not two: the brief requires the order summary to come before the button,
   and a side column on desktop puts the summary outside the reading path to the button.
   The net and the tax are derived from the all-inclusive price (`breakdown`) — the student
   sees 149 and pays 149, and the breakdown explains what they paid rather than adding to it.

   **The page is open to a visitor**, and payment is a stand-in: nothing is charged and nothing
   is sent to the server. The plan comes from the server (`getPlans`). */

export default async function CheckoutPage(props: PageProps<"/[locale]/checkout">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  /* ⚠️ **`searchParams` is read first, before any `return`, on purpose.** This is what
     makes the route always dynamic (ƒ). Had it been read after the early exit
     when `getPlans` fails, Next would have seen, during the build — with the server down —
     a page with no request read and built the error page as static, and every visitor to
     `/checkout?plan=…` would have been served it (and the retry would return the same cached copy) until
     the next deploy. So the rendering mode is not left to the server's state at build time. */
  const sp = await props.searchParams;
  const [t, facts, result] = await Promise.all([
    getTranslations("Checkout"),
    getTranslations("PlanFacts"),
    getPlans(),
  ]);

  /* Failing to read the plans is not "plan not found": show an error with a retry. */
  if (!result.ok) {
    return (
      <PageShell withFooter>
        <SiteHeader minimal />

        <Section className="pt-10 pb-16 md:pt-14">
          <div className="mx-auto w-full max-w-[34rem]">
            <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
              {t("title")}
            </h1>
            <div className="mt-8 rounded-xl bg-tint-amber p-5 md:p-6">
              <h2 className="text-lg font-bold text-ink">{t("errorTitle")}</h2>
              <p className="mt-2 leading-base text-ink-2">{t("errorBody")}</p>
              <RetryButton label={t("retry")} />
            </div>
          </div>
        </Section>
      </PageShell>
    );
  }

  const raw = Array.isArray(sp.plan) ? sp.plan[0] : sp.plan;
  const plan = planById(result.plans, raw ?? "");

  /* An unknown, unlisted or free plan is not replaced with a default plan:
     paying an amount the student did not choose is worse than a page that does not exist. */
  if (!plan || plan.price === 0) notFound();

  return (
    <PageShell withFooter>
      <SiteHeader minimal />

      <Section className="pt-10 pb-16 md:pt-14">
        <div className="mx-auto w-full max-w-[34rem]">
          <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-3 leading-base text-ink-2">
            {t("planSummary", { plan: localize(plan.name, locale), minutes: minutesLabel(facts, plan), courses: coursesLabel(facts, plan) })}
          </p>

          <CheckoutForm plan={plan} />
        </div>
      </Section>
    </PageShell>
  );
}
