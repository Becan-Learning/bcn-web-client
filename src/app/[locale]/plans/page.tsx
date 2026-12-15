import { localize } from "@/i18n/localized";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { QuietLink, Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { CheckIcon } from "@/components/becan/icons";
import { getPlans, getViewer } from "@/lib/plans/server";
import { coursesLabel, hoursLabel, minutesLabel, sessionsLabel } from "@/lib/plans/labels";
import { type PlanView } from "@/lib/plans/view";
import { PlanCard } from "@/components/becan/plan-card";
import { RetryButton } from "@/components/becan/retry-button";

/* P1 — plans.

   **The difference between the plans is quantitative, not functional.** Becan is the same in all three: the same
   explanation, the same board, the same questions and the same summary. This is the most honest card in
   the page and the strongest — so it is said explicitly at the top, and no "features" list is built
   with check marks that suggest differences that do not exist.

   For that reason the table below it is a **volume table, not a features table**: four rows, all
   quantitative, and a fifth row saying that everything else is shared.

   The card is shared with the pricing section on the landing page (`./plan-card`) so the
   pricing's look does not drift between two places. **One amber button** on the whole
   page, on the featured plan. The current plan is labeled and its button is disabled.

   Tax is not itemized here: the displayed price includes it (and the card says
   so), and the breakdown is in checkout and on the invoice.

   **The plans come from the server** (`getPlans`), and the student's current plan from
   `/me/allowance`. No estimate of the number of chapters: minutes do not translate into chapters.
   Payment is a stand-in until a gateway is available: nothing is charged and nobody's plan changes. */

/* The comparison rows — all quantitative, so the table states volume, not function. */

export async function generateMetadata({ params }: PageProps<"/[locale]/plans">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Plans" });
  return { title: t("metadataTitle"), description: t("metadataDescription") };
}

export default async function PlansPage(props: PageProps<"/[locale]/plans">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, facts, result, viewer] = await Promise.all([
    getTranslations("Plans"),
    getTranslations("PlanFacts"),
    getPlans(),
    getViewer(),
  ]);

  if (!result.ok) {
    return (
      <PageShell withFooter>
        <SiteHeader />

        <Section className="pt-12 pb-16 md:pt-16">
          <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
            {t("title")}</h1>
          <div className="mt-8 max-w-measure rounded-xl bg-tint-amber p-5 md:p-6">
            <h2 className="text-lg font-bold text-ink">{t("errorTitle")}</h2>
            <p className="mt-2 leading-base text-ink-2">{t("errorBody")}</p>
            <RetryButton label={t("retry")} />
          </div>
        </Section>
      </PageShell>
    );
  }

  const plans = result.plans;
  const ROWS: { label: string; of: (p: PlanView) => string }[] = [
    { label: t("minutes"), of: (p) => minutesLabel(facts, p) },
    { label: t("hours"), of: (p) => hoursLabel(facts, p) ?? "—" },
    { label: t("sessions"), of: (p) => sessionsLabel(facts, p) },
    { label: t("courses"), of: (p) => coursesLabel(facts, p) },
  ];

  return (
    <PageShell withFooter>
      <SiteHeader />

      <Section className="pt-12 pb-16 md:pt-16">
        <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
          {t("title")}</h1>

        {/* The most honest card in the page, at the top */}
        <p className="mt-4 max-w-measure text-lg leading-base text-ink-2">
          {t.rich("intro", { strong: (chunks) => <span className="font-semibold text-ink">{chunks}</span> })}
        </p>

        <ul className="mt-10 grid items-start gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <li key={plan.id}>
              <PlanCard
                plan={plan}
                current={viewer.planId === plan.id}
                viewer={viewer.signedIn ? "student" : "guest"}
              />
            </li>
          ))}
        </ul>

        {/* ————— Volume table — desktop ————— */}
        <div className="mt-12 hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
          <table className="w-full text-start">
            <caption className="sr-only">{t("comparisonCaption")}</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="px-5 py-4 text-start text-ink-2">
                  <span className="text-sm font-semibold">{t("comparison")}</span>
                </th>
                {plans.map((p) => (
                  <th
                    key={p.id}
                    scope="col"
                    className="px-5 py-4 text-start font-bold text-ink"
                  >
                    {localize(p.name, locale)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {ROWS.map((row) => (
                <tr key={row.label} className="border-b border-line">
                  <th
                    scope="row"
                    className="px-5 py-4 text-start text-sm font-semibold text-ink-2"
                  >
                    {row.label}
                  </th>
                  {plans.map((p) => (
                    <td key={p.id} className="px-5 py-4 text-ink">
                      {row.of(p)}
                    </td>
                  ))}
                </tr>
              ))}

              {/* The row that says everything other than the above is shared */}
              <tr>
                <th
                  scope="row"
                  className="px-5 py-4 text-start text-sm font-semibold text-ink-2"
                >
                  {t("sharedFeatures")}</th>
                {plans.map((p) => (
                  <td key={p.id} className="px-5 py-4">
                    <span className="flex items-center gap-2 text-ink">
                      <CheckIcon className="h-4 w-4 text-success" />
                      {t("included")}</span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* ————— Reassurance ————— */}
        <div className="mt-10 rounded-xl bg-tint-walnut p-5 md:p-6">
          <h2 className="font-bold text-ink">{t("beforePaying")}</h2>
          <ul className="mt-3 flex flex-col gap-2 leading-base text-ink-2">
            <li>{t("tryFree")}</li>
            <li>{t("cancel")}</li>
            <li>{t.rich("paymentMethods", { latin: (chunks) => <span dir="ltr">{chunks}</span> })}</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-x-6">
            <QuietLink href="/refunds">{t("refunds")}</QuietLink>
            <QuietLink href="/faq">{t("pricingFaq")}</QuietLink>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
