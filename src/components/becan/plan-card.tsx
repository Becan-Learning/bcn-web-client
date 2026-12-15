import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/i18n/localized";
import { Link } from "@/i18n/navigation";
import { PrimaryButton } from "@/components/becan/kit";
import { ViewerSwap } from "@/components/becan/viewer-swap";
import { coursesLabel, hoursLabel, sessionsLabel } from "@/lib/plans/labels";
import { formatPrice, type PlanView } from "@/lib/plans/view";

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

   **The prominent number is the minutes count**, and below it its translation into hours — the student does not
   measure their study in minutes, and the brief requires the translation. And there is no estimate of the number of chapters
   anywhere: minutes do not translate into chapters.

   **The price is per usage cycle (30 days), not "month"**, and the numbers come from the server. */

/** The paid plan's destination and the free plan's two buttons — their only place is here, so no caller re-decides them */
const CHECKOUT = (planId: string) => `/checkout?plan=${planId}`;
const FREE_FOR_GUEST = "/join";
const FREE_FOR_STUDENT = "/home";

export function PlanCard({
  plan,
  /** The badge appears on the featured plan alone on the landing page, and on all of them in `/plans` */
  showBadge = true,
  /** The student's current plan — it is labeled only when it is known to be theirs */
  current = false,
  /** Whom the free plan's button is drawn for: a visitor starts (`/join`), a student returns
      to their courses (`/home`), and the paid plan goes to checkout in both cases.
      `"guest"`/`"student"` for a page that knows its reader (`/plans`); and `"client"`
      for static pages: the visitor's button is drawn in the HTML and a client swaps it for the student's button
      after mount (`ViewerSwap`), so the page does not read request headers. */
  viewer = "guest",
}: {
  plan: PlanView;
  showBadge?: boolean;
  current?: boolean;
  viewer?: "guest" | "student" | "client";
}) {
  const t = useTranslations("PlanCard");
  const facts = useTranslations("PlanFacts");
  const locale = useLocale();
  const name = localize(plan.name, locale);
  const featured = plan.featured;
  const free = plan.price === 0;
  const hours = hoursLabel(facts, plan);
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
  const guestButton = () => actionButton(FREE_FOR_GUEST, t("startFree"));
  const studentButton = () => actionButton(FREE_FOR_STUDENT, t("goHome"));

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
        <h3 className="text-lg font-bold text-ink">{name}</h3>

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

      {/* Price */}
      <p className="mt-5 flex items-baseline gap-2">
        {free ? <span className="font-display text-6xl leading-none font-bold text-ink">{formatPrice(plan.price)}</span> : t.rich("price", {
          priceLabel: formatPrice(plan.price),
          price: (chunks) => <span className="font-display text-6xl leading-none font-bold text-ink">{chunks}</span>,
          unit: (chunks) => <span className="text-ink-2">{chunks}</span>,
        })}
      </p>
      <p className="mt-2 text-sm text-ink-2">
        {free ? t("freeNote") : t("vatIncluded")}
      </p>

      {/* The minutes, their translation, the courses and the sessions — no chapter count */}
      <div
        className={`mt-7 border-t pt-6 ${featured ? "border-aubergine-mid" : "border-line"
          }`}
      >
        <p className="font-display text-3xl leading-none font-bold text-ink">
          {plan.minutes === null
            ? t.rich("minutesUnlimited", {
              amount: (chunks) => <>{chunks}</>,
              unit: (chunks) => <span className="ms-2 text-base font-normal text-ink-2">{chunks}</span>,
            })
            : t.rich("minutes", {
              count: plan.minutes, countLabel: String(plan.minutes),
              amount: (chunks) => <>{chunks}</>,
              unit: (chunks) => <span className="ms-2 text-base font-normal text-ink-2">{chunks}</span>,
            })}
        </p>
        {/* Translating the minutes into hours — the student does not measure their study in minutes */}
        {hours ? <p className="mt-2 text-sm text-ink-2">{hours}</p> : null}
        <p className="mt-4 font-semibold text-ink">{coursesLabel(facts, plan)}</p>
        <p className="mt-1 text-sm text-ink-2">{t("sessionsPerPeriod", { sessions: sessionsLabel(facts, plan) })}</p>
      </div>

      {/* The action — amber on the featured plan alone */}
      <div className="mt-8 flex flex-1 items-end">
        {current ? (
          <span className="inline-flex h-14 w-full cursor-default items-center justify-center rounded-pill border border-line px-6 font-semibold text-ink-2">
            {t("current")}</span>
        ) : !free ? (
          actionButton(CHECKOUT(plan.id), t("choose", { plan: name }))
        ) : viewer === "client" ? (
          <ViewerSwap guest={guestButton()} student={studentButton()} />
        ) : viewer === "student" ? (
          studentButton()
        ) : (
          guestButton()
        )}
      </div>
    </div>
  );
}
