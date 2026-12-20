import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { formatPrice } from "@/lib/plans/view";
import type { PlanScope } from "@/lib/plans/schema";

/* The order summary: the page's anchor. It is the same surface as the featured plan card on `/plans` (an opaque aubergine surface, `data-theme="dark"`, `text-ink` pinned on the wrapper because text inside a theme
   attribute inherits the colour of `body`: see `components/becan/plan-card.tsx` and STATE pitfall 14), so the student sees the card they chose carried over to the page where they pay.

   Top to bottom: what they are buying (the Plan, what it opens, the Course), the money as rows, and the total as the page's one prominent number with "VAT included" and "until the end of finals" under it. The discount code
   sits under the total (a purchase only: an Upgrade takes none). Every number is the quote's; without a quote (a Course not chosen yet) the Plan's list price stands in. The browser works out nothing.

   Server-rendered: its only client parts arrive as `remove` and `couponField`. The focus ring is the amber (`--bcn-ring`), because the deep aubergine of the light site's ring would vanish on this surface. */

export type OrderSummaryProps = {
  planName: string;
  scope: PlanScope;
  course: { name: string; code: string } | null;
  /** An Upgrade: what the student holds now (the Plan, and the Course when it is a Single course). The price is then the difference alone. */
  upgradeFrom: { plan: string; course: string | null } | null;
  /** The Plan's price before any discount, in halalas */
  priceHalalas: number;
  /** The struck-through price, in SAR; null when there is none */
  comparePrice: number | null;
  /** The Coupon applied, with what it took off */
  discount: { halalas: number; code: string; percentOff: number | null; auto: boolean } | null;
  /** What the student pays, in halalas */
  totalHalalas: number;
  /** The Remove button of the applied Coupon (a client piece) */
  remove?: ReactNode;
  /** The discount code field (a client piece), under the total */
  couponField?: ReactNode;
};

export function OrderSummary({ planName, scope, course, upgradeFrom, priceHalalas, comparePrice, discount, totalHalalas, remove, couponField }: OrderSummaryProps) {
  const t = useTranslations("Checkout");
  const card = useTranslations("PlanCard");
  const money = (halalas: number) => t("amount", { amount: formatPrice(halalas / 100) });

  return (
    <section
      aria-labelledby="order-title"
      data-theme="dark"
      className="rounded-xl bg-aubergine-deep p-6 text-ink shadow-lift [--bcn-ring:var(--bcn-pressable)] md:p-8"
    >
      <p className="text-sm font-semibold text-ink-2">{upgradeFrom ? t("upgrade.label") : t("orderLabel")}</p>
      <h2 id="order-title" className="mt-1 font-display text-2xl leading-snug font-bold text-ink">{planName}</h2>
      <p className="mt-1 text-ink-2">{card(`scope.${scope}.main`)}</p>

      {course ? (
        <div className="mt-4 rounded-lg border border-aubergine-mid p-4">
          <p className="text-xs font-semibold text-ink-2">{t("summary.course")}</p>
          <p className="mt-1 font-semibold text-ink">{course.name}</p>
          <span dir="ltr" className="mt-2 inline-block rounded-pill border border-aubergine-mid px-2 py-0.5 text-xs font-semibold text-ink-2">{course.code}</span>
        </div>
      ) : null}

      {upgradeFrom ? (
        /* What the student holds now, and that it is kept. */
        <p className="mt-4 leading-base text-ink-2">
          {upgradeFrom.course ? t("upgrade.holdsCourse", { plan: upgradeFrom.plan, course: upgradeFrom.course }) : t("upgrade.holds", { plan: upgradeFrom.plan })}
        </p>
      ) : (
        <dl className="mt-6 flex flex-col gap-3 border-t border-aubergine-mid pt-5">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-ink-2">{t("summary.price")}</dt>
            <dd className="flex flex-wrap items-baseline justify-end gap-x-2 font-semibold text-ink">
              {comparePrice !== null ? (
                <del className="font-normal text-ink-2">
                  <span className="sr-only">{card("comparePriceLabel")} </span>
                  {card("comparePrice", { priceLabel: formatPrice(comparePrice) })}
                </del>
              ) : null}
              <span>{money(priceHalalas)}</span>
            </dd>
          </div>
          {discount ? (
            <div data-testid="coupon-applied" className="flex items-start justify-between gap-4">
              <dt>
                <span className="block text-ink-2">{discount.percentOff ? t("coupon.discountPercent", { percent: discount.percentOff }) : t("coupon.discount")}</span>
                <span className="flex flex-wrap items-center gap-x-4">
                  <span className="text-sm text-ink-2">
                    {discount.auto ? t("coupon.appliedAuto", { code: discount.code }) : t.rich("coupon.codeLine", { code: discount.code, ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi> })}
                  </span>
                  {remove}
                </span>
              </dt>
              {/* `dir="ltr"` keeps the minus sign before the amount in Arabic too. */}
              <dd dir="ltr" className="font-semibold whitespace-nowrap text-ink">{`− ${money(discount.halalas)}`}</dd>
            </div>
          ) : null}
        </dl>
      )}

      {/* The total: the page's one prominent number. */}
      <div className="mt-5 border-t border-aubergine-mid pt-5">
        <p className="text-sm font-semibold text-ink-2">{upgradeFrom ? t("summary.difference") : t("summary.total")}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
          {card.rich("price", {
            priceLabel: formatPrice(totalHalalas / 100),
            price: (chunks) => <span className="font-display text-6xl leading-none font-bold text-ink">{chunks}</span>,
            unit: (chunks) => <span className="text-ink-2">{chunks}</span>,
          })}
        </p>
        <p className="mt-3 font-semibold text-ink">{card("untilFinals")}</p>
        <p className="mt-1 text-sm text-ink-2">{card("vatIncluded")}</p>
        {upgradeFrom ? <p className="mt-4 leading-base font-semibold text-ink">{t("upgrade.carryOver")}</p> : null}
      </div>

      {couponField}
    </section>
  );
}
