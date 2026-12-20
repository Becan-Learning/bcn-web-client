import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { PageShell, QuietLink, Section, SiteHeader } from "@/components/becan/kit";
import { getQuote } from "@/lib/checkout/server";
import { getPlans, getViewer } from "@/lib/plans/server";
import { COUPON_CODE_PARAM, codeFromParam } from "@/lib/checkout/coupon";
import { PLANS_COURSE_PARAM } from "@/lib/plans/course-param";
import { isPaid } from "@/lib/plans/view";
import { PlanCard } from "@/components/becan/plan-card";
import { RetryButton } from "@/components/becan/retry-button";

/* P1 — plans: the finals offer (ADR 0021 in the workspace repo).

   **The difference between the plans is what they open, not what Becan does.** Becan is the same in all three: the same
   explanation, the same board, the same questions. This is the most honest card in the page — so it is said explicitly
   at the top, and no "features" list or comparison table is built with marks that suggest differences that do not exist
   (there is no minutes, Sessions or Courses table any more: no Plan limits them).

   The card is shared with the pricing section on the landing page (`components/becan/plan-card`) so the pricing's look
   does not drift between two places. **One amber button** on the whole page, on the featured plan. The current plan is
   labeled and its button is disabled.

   **A paid card leads to the payment page** (`/checkout?plan=…`), carrying the Course the student came from when the page
   was opened from a locked Chapter (`/plans?course=<course id>`, read with `PLANS_COURSE_PARAM`), and a discount code from a link (`/plans?code=<code>`, web ticket 157) the same way. A guest signs up first
   and lands on the same payment page. When the backend lists no paid Plan (the Term has ended) the page shows the Free
   card and a line that the next term's offer opens soon.

   **What the student holds changes the paid cards** (`PlanCard`'s `held`, read from their allowance): a Single course student sees All courses as an **Upgrade** for the difference, which is the backend's quote for
   `plan=all-courses` with no Course (`getQuote`; the page never subtracts two prices), and an All courses student is told on both paid cards that they have everything. A quote that cannot be read leaves the Upgrade card
   without a price, still leading to the payment page, which asks again. A Course remembered in the URL does not follow an Upgrade: it is the student's own Course that stays.

   Nothing here promises a payment method or a renewal that does not exist: the real offer is one payment on the
   payment page by mada, Visa or Mastercard (ADR 0022), valid until the end of finals.

   **The plans come from the server** (`getPlans`), and the student's current plan from `/me/allowance`. This page reads
   `searchParams` and the session, so it is always dynamic. */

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
  const search = await props.searchParams;
  const rawCourse = search[PLANS_COURSE_PARAM];
  const courseId = (Array.isArray(rawCourse) ? rawCourse[0] : rawCourse) || null;
  /* A discount code from a shared or emailed link (`/plans?code=SARA10`): lowercased, anything but English letters and digits dropped, and carried to the payment page (through sign-up too) by the paid buttons. */
  const code = codeFromParam(search[COUPON_CODE_PARAM]);
  const [t, result, viewer] = await Promise.all([
    getTranslations("Plans"),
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
  /* The Upgrade's price: only for a Single course student, and only when All courses is on sale. A refusal or an outage is "no price", never a reason to fail the page. */
  const allCourses = plans.find((plan) => plan.scope === "all-courses");
  const quote = viewer.scope === "one-course" && allCourses ? await getQuote(allCourses.id, null) : null;
  const upgrade = quote?.ok && quote.data.kind === "upgrade" ? { priceHalalas: quote.data.totalHalalas } : null;
  const anyPaid = plans.some(isPaid);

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

        {/* `pt` leaves room for the featured card's raised height so it is not clipped */}
        <ul className="mt-10 grid items-stretch gap-4 md:grid-cols-3 md:pt-3">
          {plans.map((plan) => (
            <li key={plan.id}>
              <PlanCard
                plan={plan}
                courseId={courseId}
                code={code}
                current={viewer.planId === plan.id}
                viewer={viewer.signedIn ? "student" : "guest"}
                held={viewer.scope}
                upgrade={upgrade}
              />
            </li>
          ))}
        </ul>

        {anyPaid ? null : <p className="mt-6 max-w-measure text-lg leading-base text-ink">{t("noPaidPlans")}</p>}

        {/* ————— Before you pay ————— */}
        <div className="mt-10 rounded-xl bg-tint-walnut p-5 md:p-6">
          <h2 className="font-bold text-ink">{t("beforePaying")}</h2>
          <ul className="mt-3 flex flex-col gap-2 leading-base text-ink-2">
            <li>{t("tryFree")}</li>
            {anyPaid ? (
              <>
                <li>{t("howToPay")}</li>
                <li>{t("validUntil")}</li>
              </>
            ) : null}
          </ul>
          <div className="mt-4 flex flex-wrap gap-x-6">
            <QuietLink href="/faq">{t("pricingFaq")}</QuietLink>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
