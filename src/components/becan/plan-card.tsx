import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/i18n/localized";
import { Link } from "@/i18n/navigation";
import { PrimaryButton } from "@/components/becan/kit";
import { ViewerSwap } from "@/components/becan/viewer-swap";
import { checkoutHref, signUpThenCheckoutHref } from "@/lib/plans/course-param";
import type { PlanScope } from "@/lib/plans/schema";
import { formatPrice, isPaid, type PlanView } from "@/lib/plans/view";

/* The plan card — shared between the pricing section on the landing page and the `/plans` page,
   so the pricing's look does not drift between two places.

   **The featured one is an opaque aubergine surface, not a light fill**: a colored border
   and a light fill read as "slightly different", while an opaque surface reads
   as "this is the one". On desktop it also rises a step with a shadow and an offset, so it reads as raised,
   not adjacent.

   And `data-theme="dark"` on it flips the tokens to their dark versions — so the text
   becomes light and the amber becomes `--amber-bright`, and its button reads on
   the deep aubergine instead of dissolving into it. It is the same pattern as `CaptureBand`.

   **And `text-ink` is fixed on the wrapper**: text inside a theme attribute inherits the color of
   `body`, not of the surface — a pitfall recorded in docs/STATE.md (pitfall 14).

   **The prominent number is the price** (ADR 0021): a paid card shows it with the struck-through price beside it and
   "until the end of finals" under it, every time. What a card says about what it opens comes from the Plan's `scope`
   (`PlanCard.scope.*` in `messages/`); the prices, the struck-through price and the Free cap come from the backend.
   **A paid Plan's Live answer cap is never shown here**, and there is no "per month": a Free Period is 30 days.

   **What the student already holds changes the paid cards** (`held`, from the student's allowance; only `/plans` knows it, so the landing's cards never change):
   - on **Single course**, the All courses card is an **Upgrade** (`upgrading`): the price is the difference the backend quoted (`upgrade`; never computed here from two prices), and the card says the questions already used carry over and the
     Course they hold stays open. Without a quote (the backend could not be asked) the card still leads to the payment page, which asks again and says the price there.
   - on **All courses**, both paid cards say the student already has everything and offer nothing to buy (`covered`); the All courses card keeps its "current plan" label. */

/** The free plan's two buttons — their only place is here, so no caller re-decides them */
const FREE_FOR_GUEST = "/join";
const FREE_FOR_STUDENT = "/home";

export function PlanCard({
  plan,
  /** The badge appears on the featured plan alone on the landing page, and on all of them in `/plans` */
  showBadge = true,
  /** The student's current plan — it is labeled only when it is known to be theirs */
  current = false,
  /** The Course the student came from (a locked Chapter), carried to the payment page */
  courseId = null,
  /** The discount code of the link the student came by (`/plans?code=`), already cleaned: carried to the payment page, never on an Upgrade */
  code = null,
  /** Whom the buttons are drawn for: a visitor starts (`/join`, or sign-up and then the payment page for a paid plan),
      a student returns to their courses (`/home`) or goes to the payment page.
      `"guest"`/`"student"` for a page that knows its reader (`/plans`); and `"client"`
      for static pages: the visitor's button is drawn in the HTML and a client swaps it for the student's button
      after mount (`ViewerSwap`), so the page does not read request headers. */
  viewer = "guest",
  /** What the student's own Plan opens, when the page knows it (a signed-in student on `/plans`) */
  held = null,
  /** The Upgrade's quote for a Single course student: what they pay for All courses, in halalas. Null when none could be read. */
  upgrade = null,
}: {
  plan: PlanView;
  showBadge?: boolean;
  current?: boolean;
  courseId?: string | null;
  code?: string | null;
  viewer?: "guest" | "student" | "client";
  held?: PlanScope | null;
  upgrade?: { priceHalalas: number } | null;
}) {
  const t = useTranslations("PlanCard");
  const locale = useLocale();
  const featured = plan.featured;
  const paid = isPaid(plan);
  /* The student has every Course already: nothing on a paid card is for sale. */
  const covered = paid && held === "all-courses";
  /* The student holds one Course: All courses is theirs for the difference, not at its own price. */
  const upgrading = !current && plan.scope === "all-courses" && held === "one-course";
  /* The all-courses card is titled in full; the others carry the name the backend sends. */
  const name = localize(plan.name, locale);
  const title = plan.scope === "all-courses" ? t("scope.all-courses.title") : name;
  const actionButton = (to: string, label: string) =>
    featured ? (
      <PrimaryButton href={to} className="w-full">
        {label}
      </PrimaryButton>
    ) : (
      <Link
        href={to}
        className="inline-flex h-14 w-full items-center justify-center rounded-pill border border-aubergine-mid px-6 font-semibold text-aubergine-base"
      >
        {label}
      </Link>
    );
  const button = (guestTo: string, studentTo: string, guestLabel: string, studentLabel: string) => {
    if (viewer === "student") return actionButton(studentTo, studentLabel);
    if (viewer === "guest") return actionButton(guestTo, guestLabel);
    return <ViewerSwap guest={actionButton(guestTo, guestLabel)} student={actionButton(studentTo, studentLabel)} />;
  };
  const priceNumber = (chunks: ReactNode) => <span className="font-display text-6xl leading-none font-bold text-ink">{chunks}</span>;

  return (
    <div
      {...(featured ? { "data-theme": "dark" as const } : {})}
      className={`flex h-full flex-col rounded-xl p-6 md:p-8 ${featured
        ? "bg-aubergine-deep text-ink shadow-lift md:-translate-y-3"
        : "border border-line bg-surface text-ink"
        }`}
    >
      {/* Name and badge — the badge always reserves its line so the cards do not differ in height */}
      <div className="flex min-h-8 items-start justify-between gap-2">
        <h3 className="text-lg font-bold text-ink">{title}</h3>

        {current ? (
          <span className="shrink-0 rounded-pill border border-line px-3 py-1 text-xs font-semibold text-ink-2">
            {t("current")}</span>
        ) : showBadge && plan.badge ? (
          <span
            className={`shrink-0 rounded-pill px-3 py-1 text-xs font-semibold ${featured
              ? "bg-pressable text-on-pressable"
              : "border border-aubergine-mid text-aubergine-base"
              }`}
          >
            {localize(plan.badge, locale)}
          </span>
        ) : null}
      </div>

      {covered ? (
        /* Nothing to buy: the line replaces the price, so no number invites a payment that the backend would refuse. */
        <div className="mt-5">
          <p className="font-display text-2xl leading-snug font-bold text-ink">{t("covered.main")}</p>
          <p className="mt-2 text-ink-2">{t("covered.detail")}</p>
        </div>
      ) : (
        <>
          {/* Price: the number, the struck-through price beside it, then "until the end of finals" and VAT — every time a price appears */}
          {upgrading ? <p className="mt-5 text-sm font-semibold text-ink-2">{t("upgrade.label")}</p> : null}
          {upgrading && upgrade === null ? (
            <p className="mt-2 text-lg font-semibold text-ink">{t("upgrade.priceOnPaymentPage")}</p>
          ) : (
            <p className={`${upgrading ? "mt-2" : "mt-5"} flex flex-wrap items-baseline gap-x-3 gap-y-1`}>
              {t.rich("price", {
                priceLabel: formatPrice(upgrading && upgrade ? upgrade.priceHalalas / 100 : plan.price),
                price: priceNumber,
                unit: (chunks) => <span className="text-ink-2">{chunks}</span>,
              })}
              {/* An Upgrade has no struck-through price: the difference is the whole offer */}
              {!upgrading && plan.comparePrice !== null ? (
                <del className="text-lg text-ink-2">
                  <span className="sr-only">{t("comparePriceLabel")} </span>
                  {t("comparePrice", { priceLabel: formatPrice(plan.comparePrice) })}
                </del>
              ) : null}
            </p>
          )}
          {paid && !(upgrading && upgrade === null) ? (
            <>
              <p className="mt-2 font-semibold text-ink">{t("untilFinals")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("vatIncluded")}</p>
            </>
          ) : null}
        </>
      )}

      {/* What the plan opens — from its scope, not from numbers the backend no longer sends */}
      <div
        className={`mt-7 border-t pt-6 ${featured ? "border-aubergine-mid" : "border-line"
          }`}
      >
        <p className="font-display text-2xl leading-snug font-bold text-ink">{t(`scope.${plan.scope}.main`)}</p>
        <p className="mt-2 text-ink-2">{upgrading ? t("upgrade.carryOver") : t(`scope.${plan.scope}.detail`)}</p>
        {plan.liveAnswerCap !== null ? (
          <p className="mt-4 font-semibold text-ink">
            {t("liveAnswersPerPeriod", { count: plan.liveAnswerCap, countLabel: String(plan.liveAnswerCap) })}
          </p>
        ) : null}
      </div>

      {/* The action — amber on the featured plan alone */}
      <div className="mt-8 flex flex-1 items-end">
        {current ? (
          <span className="inline-flex h-14 w-full cursor-default items-center justify-center rounded-pill border border-line px-6 font-semibold text-ink-2">
            {t("current")}</span>
        ) : covered ? null : upgrading ? (
          actionButton(checkoutHref(plan.id, null), t("upgrade.action"))
        ) : paid ? (
          button(
            signUpThenCheckoutHref(plan.id, courseId, code ? { code } : {}),
            checkoutHref(plan.id, courseId, code ? { code } : {}),
            t("choose", { plan: name }),
            t("choose", { plan: name }),
          )
        ) : (
          button(FREE_FOR_GUEST, FREE_FOR_STUDENT, t("startFree"), t("goHome"))
        )}
      </div>
    </div>
  );
}
