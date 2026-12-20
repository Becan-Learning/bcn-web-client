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
import { getCourses, getEnrollments } from "@/lib/courses/server";
import { COUPON_CODE_PARAM, WITHOUT_COUPON_PARAM, codeFromParam, couponRefusal, type CouponReason, type CouponRequest } from "@/lib/checkout/coupon";
import { getQuote } from "@/lib/checkout/server";
import { CHECKOUT_PLAN_PARAM, PLANS_COURSE_PARAM, checkoutHref, plansHref, signUpThenCheckoutHref } from "@/lib/plans/course-param";
import { getPlans, getViewer } from "@/lib/plans/server";
import { isPaid, planById } from "@/lib/plans/view";
import { CardPlaceholder, CheckoutFrame, CheckoutLayout } from "./checkout-view";
import { CoursePicker, type CourseOption } from "./course-picker";
import { CouponPanel, CouponRemove } from "./coupon-panel";
import { CoveredNotice } from "./covered-notice";
import { Notice, noticeActionClass } from "./notice";
import { OrderSummary } from "./order-summary";
import { PaymentForm } from "./payment-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Checkout" });
  return { title: t("metadataTitle") };
}

/* P2: the payment page (ADR 0022, web ticket 155). The student pays by card in Moyasar's Payment Form, inside this page, and the content opens at once.

   What the page does, in order:
   - **A guest** is sent to sign up and returns to this same URL (`signUpThenCheckoutHref`). An unknown Plan, the Free Plan or a Plan the backend no longer sells is a 404: asking a student to pay for a Plan that cannot be
     opened is worse than a page that does not exist.
   - **Single course** asks for a Course first (`CoursePicker`, preselected from the `course` parameter; it gets the published Courses, the student's own university and the Courses they already have). The quote is read for that Course only.
   - **The quote** (`GET /me/checkout/quote`) is what the page shows in the order summary (the Plan, the Course, the price, the discount and the total, VAT included) and what the form is built from, down to the publishable key. The page never sends an amount.
     Starting a Payment recomputes it on the server, and the form refuses to go on if the total differs from the one shown (`lib/checkout/form-options.ts`).
   - **A student who already has what the page sells** is told so, with nothing to pay.
   - **An Upgrade** (web ticket 156): a student on Single course who opens All courses (`plan=all-courses`, no Course) gets a quote with `kind: "upgrade"`. The page shows what they hold now and the difference the backend quoted as the
     total, says the questions already used carry over and the Course they hold stays open, and builds the same form from the quote (`initiatePayment` starts it with the quote's Plan and no Course, which is what the backend
     reads as an Upgrade). The price is the quote's alone, never two Plan prices subtracted here.
   **A discount code** (web ticket 157) sits under the summary's total, on a purchase only: no Coupon ever applies to an Upgrade, so there is no field on one and a `code` in the URL is not sent for one (the student's Plan, from
   `getViewer`, says it is an Upgrade before the quote is asked; a quote that still answers `COUPON_NOT_FOR_UPGRADE` is asked again with no code, in silence). The URL carries the student's choice, so a reload, a link and a
   sign-up keep it: `code=<code>` (typed or from a link, lowercased and cleaned by `codeFromParam`) or `withoutCoupon=true` (Remove). The quote is read with exactly that, and the start sends the same.
   - **A refused code** never blocks paying: the page asks again with no code, shows that price and the reason in the student's language (`CouponPanel`), and the student pays without it or tries another. With no code the
     backend applies the Account's own email-tied Coupon if there is one, shown as applied with a Remove; the form's start then sends no code either.
   - **The total is the quote's**: the browser never works out a discount.

   The URL is `/checkout?plan=<plan id>&course=<course id>&code=<code>` (`checkoutHref`).

   ⚠️ **`searchParams` is read first, before any `return`, on purpose.** It makes the route always dynamic (ƒ). Read after an early exit when `getPlans` fails, a build with the backend down would see a page with no request
   read and prerender its error card, and every visitor would be served that card (and its retry would return the same cached copy) until the next deploy. The page must be dynamic for another reason too: its Content
   Security Policy carries a nonce that exists only per request (`proxy.ts`). */

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function CheckoutPage(props: PageProps<"/[locale]/checkout">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const search = await props.searchParams;
  const planId = first(search[CHECKOUT_PLAN_PARAM]);
  const rememberedCourseId = first(search[PLANS_COURSE_PARAM]) || null;
  /* What the URL says about a Coupon: a code (cleaned: anything but English letters and digits is dropped), or "none, not even mine". A code wins over `withoutCoupon`, as it does in the backend. */
  const urlCode = codeFromParam(search[COUPON_CODE_PARAM]);
  const urlCoupon: CouponRequest = urlCode ? { code: urlCode } : first(search[WITHOUT_COUPON_PARAM]) === "true" ? { withoutCoupon: true } : {};
  /* The account read throws on an outage: the error screen with a retry, never "signed out". */
  const [t, result, account] = await Promise.all([
    getTranslations("Checkout"),
    getPlans(),
    getAccount(),
  ]);

  const shell = (body: ReactNode) => (
    <PageShell withFooter>
      <SiteHeader minimal />

      <Section className="pt-6 pb-16 md:pt-8">
        <div className="mx-auto w-full max-w-[64rem]">{body}</div>
      </Section>
    </PageShell>
  );

  /* Failing to read what the page needs is not "plan not found": show an error with a retry. */
  const failure = () =>
    shell(
      <CheckoutFrame backHref="/plans">
        <Notice title={t("errorTitle")} actions={<RetryButton label={t("retry")} className={noticeActionClass} />}>
          <p>{t("errorBody")}</p>
        </Notice>
      </CheckoutFrame>,
    );
  if (!result.ok) return failure();

  const plan = planById(result.plans, planId);
  /* An unknown, unlisted or free plan is not replaced with a default plan: paying an amount the student did not choose is worse than a page that does not exist. */
  if (!plan || !isPaid(plan)) notFound();
  /* A guest signs up first and comes back to the same Plan and Course. */
  if (!account) return redirect({ locale, href: signUpThenCheckoutHref(plan.id, rememberedCourseId, urlCoupon) });

  /* Only Single course asks for a Course. A Course the page cannot offer (unknown, or not published) is ignored: the student picks again. */
  const needsCourse = plan.scope === "one-course";
  /* What /home lists as the student's own Courses puts them first in the picker; if that read fails the group is simply left out. */
  const [coursesRead, enrollmentsRead] = needsCourse ? await Promise.all([getCourses(), getEnrollments()]) : [null, null];
  const courses: CourseOption[] = coursesRead
    ? readOrThrow(coursesRead)
        .filter((course) => course.publishedChapterCount > 0)
        .map((course) => ({
          id: course.id,
          code: course.code,
          name: course.name,
          institution: course.institution,
          icon: course.icon,
          tone: course.tone,
        }))
    : [];
  const ownCourseIds = enrollmentsRead?.ok ? enrollmentsRead.data.map((enrollment) => enrollment.course.id) : [];
  const courseId = courses.some((course) => course.id === rememberedCourseId) ? rememberedCourseId : null;
  const backHref = courseId ? plansHref(courseId) : "/plans";

  /* The quote, once there is a Course where one is needed. `coupon` is what it was asked about a Coupon, and what the start will be asked too. */
  let coupon = urlCoupon;
  /* All courses is an Upgrade for a student on Single course, and an Upgrade takes no code: it is not sent (every refused code counts against the hourly limit). */
  if (coupon.code && plan.scope === "all-courses" && (await getViewer()).scope === "one-course") coupon = {};
  let quoteResult = !needsCourse || courseId ? await getQuote(plan.id, courseId, coupon) : null;
  let refusedCode: CouponReason | null = null;
  if (quoteResult && !quoteResult.ok && coupon.code) {
    /* A code that did not work does not stop the page: ask again with no code (the Account's own Coupon, if it has one, applies) and say why. */
    const refusal = couponRefusal(quoteResult.status ?? 0, quoteResult.code);
    if (refusal) {
      if (refusal !== "upgrade") refusedCode = refusal;
      coupon = {};
      quoteResult = await getQuote(plan.id, courseId, coupon);
    }
  }
  if (quoteResult && !quoteResult.ok) {
    const { status, code } = quoteResult;
    if (status === 401) return redirect({ locale, href: `/sign-in?${new URLSearchParams({ next: checkoutHref(plan.id, courseId, urlCoupon) })}` });
    /* The student already has what the page sells: said plainly, with nothing to pay and no price to read. */
    if (status === 409 && (code === "ALREADY_COVERED" || code === "NOTHING_TO_BUY")) {
      return shell(<CheckoutFrame backHref={backHref}><CoveredNotice /></CheckoutFrame>);
    }
    if (code === "PLAN_NOT_AVAILABLE" || code === "PLAN_NOT_FOUND" || code === "PLAN_NOT_PAID") notFound();
    /* An outage, or any answer this page has no words for: the error card. The student has been charged nothing. */
    return failure();
  }
  const quote = quoteResult?.data ?? null;
  /* An Upgrade is told apart by the backend's quote, never guessed from the Plans: its price is a difference, and what the student holds is part of what they read. */
  const upgradeFrom = quote?.kind === "upgrade" ? quote.from : null;

  /* The summary comes from the quote when there is one (what the student will pay), otherwise from the Plan list. */
  /* `priceHalalas` is what the student pays (the quote's total); the quote's own price before a discount is `quote.priceHalalas`. */
  const priceHalalas = quote?.totalHalalas ?? Math.round(plan.price * 100);
  const comparePrice = quote ? (quote.comparePriceHalalas === null ? null : quote.comparePriceHalalas / 100) : plan.comparePrice;
  const planName = quote ? localize(quote.plan.name, locale) : localize(plan.name, locale);
  const courseName = quote?.course ? localize(quote.course.name, locale) : null;

  const stepOfCard = needsCourse ? 2 : null;
  const discount = quote?.coupon ? { halalas: quote.discountHalalas, code: quote.coupon.code, percentOff: quote.coupon.percentOff ?? null, auto: quote.coupon.auto } : null;

  return shell(
    <CheckoutLayout
      backHref={backHref}
      course={
        needsCourse ? (
          <CoursePicker
            planId={plan.id}
            courses={courses}
            courseId={courseId}
            coupon={urlCoupon}
            institutionId={account.user.institutionId ?? null}
            ownCourseIds={ownCourseIds}
          />
        ) : null
      }
      summary={
        <OrderSummary
          planName={planName}
          scope={plan.scope}
          course={quote?.course ? { name: courseName ?? "", code: quote.course.code } : null}
          upgradeFrom={upgradeFrom ? { plan: localize(upgradeFrom.plan.name, locale), course: upgradeFrom.course ? localize(upgradeFrom.course.name, locale) : null } : null}
          priceHalalas={quote ? quote.priceHalalas : priceHalalas}
          comparePrice={comparePrice}
          discount={discount}
          totalHalalas={priceHalalas}
          remove={discount ? <CouponRemove planId={plan.id} courseId={courseId} code={discount.code} /> : null}
          couponField={
            quote && !upgradeFrom ? (
              <CouponPanel
                key={`${quote.coupon?.code ?? ""}:${urlCode ?? ""}:${refusedCode ?? ""}`}
                planId={plan.id}
                courseId={courseId}
                applied={quote.coupon !== null}
                typed={urlCode ?? ""}
                reason={urlCode ? refusedCode : null}
              />
            ) : null
          }
        />
      }
      card={
        quote ? (
          /* A new quote is a new form: the Course, the price or the key changed. */
          <PaymentForm key={`${quote.plan.id}:${quote.course?.id}:${quote.totalHalalas}:${quote.publishableKey}:${quote.coupon?.code}`} quote={quote} coupon={quote.kind === "upgrade" ? {} : coupon} language={locale} step={stepOfCard} />
        ) : courses.length > 0 ? (
          <CardPlaceholder step={stepOfCard} />
        ) : null
      }
    />,
  );
}
