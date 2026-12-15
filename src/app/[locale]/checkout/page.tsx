import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell, Section, SiteHeader } from "@/components/becan/kit";
import { RetryButton } from "@/components/becan/retry-button";
import { getAccount } from "@/lib/auth/session";
import { readOrThrow } from "@/lib/backend/backend-outage";
import { getCourses } from "@/lib/courses/server";
import { CHECKOUT_PLAN_PARAM, PLANS_COURSE_PARAM, signUpThenCheckoutHref } from "@/lib/plans/course-param";
import { getPlans } from "@/lib/plans/server";
import { formatPrice, isPaid, planById } from "@/lib/plans/view";
import { PaymentPanel, type CourseOption } from "./payment-panel";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Checkout" });
  return { title: t("metadataTitle") };
}

/* P2: the payment page (ADR 0021, web ticket 130).

   There is no payment gateway. The student transfers the price to Becan's bank account, sends the receipt to customer service on
   WhatsApp, and staff activate the Plan. So the page is a reading path with one action: the Plan and the amount, the Course
   (Single course only), three steps, the bank details to copy, and the one amber button that opens WhatsApp with a ready message.

   The URL is `/checkout?plan=<plan id>&course=<course id>` (`checkoutHref`); `course` is optional and only preselects the Course.
   **The page needs a signed-in student**: a guest is sent to sign up and returns to this same URL (`signUpThenCheckoutHref`). An unknown Plan, the
   Free Plan or a paid Plan the backend no longer lists (its Term has ended) is a 404: asking a student to pay for a Plan that cannot be
   activated is worse than a page that does not exist. A student already on Single course who opens All courses sees the normal page: the
   difference is settled on WhatsApp.

   ⚠️ **`searchParams` is read first, before any `return`, on purpose.** It makes the route always dynamic (ƒ). Read after an early exit
   when `getPlans` fails, a build with the backend down would see a page with no request read and prerender its error card, and every
   visitor would be served that card (and its retry would return the same cached copy) until the next deploy. */

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function CheckoutPage(props: PageProps<"/[locale]/checkout">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const search = await props.searchParams;
  const planId = first(search[CHECKOUT_PLAN_PARAM]);
  const rememberedCourseId = first(search[PLANS_COURSE_PARAM]) || null;
  /* The account read throws on an outage: the error screen with a retry, never "signed out". */
  const [t, card, result, account] = await Promise.all([
    getTranslations("Checkout"),
    getTranslations("PlanCard"),
    getPlans(),
    getAccount(),
  ]);

  const shell = (body: ReactNode) => (
    <PageShell withFooter>
      <SiteHeader minimal />

      <Section className="pt-10 pb-16 md:pt-14">
        <div className="mx-auto w-full max-w-[34rem]">{body}</div>
      </Section>
    </PageShell>
  );

  /* Failing to read the plans is not "plan not found": show an error with a retry. */
  if (!result.ok) {
    return shell(
      <>
        <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">{t("title")}</h1>
        <div className="mt-8 rounded-xl bg-tint-amber p-5 md:p-6">
          <h2 className="text-lg font-bold text-ink">{t("errorTitle")}</h2>
          <p className="mt-2 leading-base text-ink-2">{t("errorBody")}</p>
          <RetryButton label={t("retry")} />
        </div>
      </>,
    );
  }

  const plan = planById(result.plans, planId);
  /* An unknown, unlisted or free plan is not replaced with a default plan: paying an amount the student did not choose is worse than a page that does not exist. */
  if (!plan || !isPaid(plan)) notFound();
  /* A guest signs up first and comes back to the same Plan and Course. */
  if (!account) return redirect({ locale, href: signUpThenCheckoutHref(plan.id, rememberedCourseId) });

  /* Only Single course asks for a Course. A Course the page cannot offer (unknown, or not published) is ignored: the student picks again. */
  const needsCourse = plan.scope === "one-course";
  const courses: CourseOption[] = needsCourse
    ? readOrThrow(await getCourses())
        .filter((course) => course.publishedChapterCount > 0)
        .map((course) => ({
          id: course.id,
          name: localize(course.name, locale),
          code: course.code,
          institution: localize(course.institution.name, locale),
        }))
    : [];
  const initialCourseId = courses.some((course) => course.id === rememberedCourseId) ? rememberedCourseId : null;

  return shell(
    <>
      <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">{t("title")}</h1>

      {/* The Plan and the amount: the page's one prominent number. Prices include VAT. */}
      <section aria-labelledby="plan-name" className="mt-8 rounded-xl bg-tint-walnut p-5 md:p-6">
        <p className="text-sm font-semibold text-ink-2">{t("planLabel")}</p>
        <h2 id="plan-name" className="mt-1 text-lg font-bold text-ink">{localize(plan.name, locale)}</h2>
        <p className="mt-1 text-ink-2">{card(`scope.${plan.scope}.main`)}</p>

        <p className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {card.rich("price", {
            priceLabel: formatPrice(plan.price),
            price: (chunks) => <span className="font-display text-6xl leading-none font-bold text-ink">{chunks}</span>,
            unit: (chunks) => <span className="text-ink-2">{chunks}</span>,
          })}
          {plan.comparePrice !== null ? (
            <del className="text-lg text-ink-2">
              <span className="sr-only">{card("comparePriceLabel")} </span>
              {card("comparePrice", { priceLabel: formatPrice(plan.comparePrice) })}
            </del>
          ) : null}
        </p>
        <p className="mt-2 font-semibold text-ink">{card("untilFinals")}</p>
        <p className="mt-1 text-sm text-ink-2">{card("vatIncluded")}</p>
      </section>

      <PaymentPanel
        planName={localize(plan.name, locale)}
        amount={t("amount", { amount: formatPrice(plan.price) })}
        needsCourse={needsCourse}
        courses={courses}
        initialCourseId={initialCourseId}
        email={account.user.email}
      />
    </>,
  );
}
