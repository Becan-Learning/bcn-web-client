"use client";

import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ErrorText, FieldLabel, TextField } from "@/components/becan/kit";
import { useRouter } from "@/i18n/navigation";
import { COUPON_CODE_MAX, isSendableCode, typedCode, type CouponReason } from "@/lib/checkout/coupon";
import type { CheckoutQuote } from "@/lib/checkout/schema";
import { checkoutHref } from "@/lib/plans/course-param";
import { formatPrice } from "@/lib/plans/view";
import { noticeActionClass } from "./notice";

/* The discount code of a purchase (web ticket 157; never rendered for an Upgrade, which takes none).

   - **No Coupon applied**: a field that lowercases what is typed and keeps only English letters and digits. Apply reloads the page's own URL with `code=<code>`: the quote is read on the server with that code, so the price, the
     discount and the total below are the backend's, and a refused code comes back here as `reason` with the price unchanged. A refused code never blocks paying.
   - **A Coupon applied** (typed, or applied by the backend for the Account's own email): what it took off, the total, and Remove, which reloads the URL with `withoutCoupon=true` so no Coupon is applied at all.
   The browser never works out a discount: every number here is the quote's. */

export type CouponPanelProps = {
  planId: string;
  courseId: string | null;
  quote: Pick<CheckoutQuote, "priceHalalas" | "discountHalalas" | "totalHalalas" | "coupon">;
  /** The code the page was opened with (the field's starting value, and the one `reason` is about) */
  typed: string;
  /** Why `typed` was not applied */
  reason: CouponReason | null;
};

export function CouponPanel({ planId, courseId, quote, typed, reason }: CouponPanelProps) {
  const t = useTranslations("Checkout");
  const uid = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(typed);
  const { coupon } = quote;
  const go = (href: string) => startTransition(() => router.replace(href, { scroll: false }));
  const money = (halalas: number) => t("amount", { amount: formatPrice(halalas / 100) });

  if (coupon) {
    return (
      <div aria-busy={pending} className="mt-5 border-t border-line pt-5" data-testid="coupon-applied">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="font-semibold text-ink">
            {t(coupon.auto ? "coupon.appliedAuto" : "coupon.applied", { code: coupon.code })}
          </p>
          <button
            type="button"
            className={noticeActionClass}
            disabled={pending}
            aria-label={t("coupon.removeLabel", { code: coupon.code })}
            onClick={() => go(checkoutHref(planId, courseId, { withoutCoupon: true }))}
          >
            {t("coupon.remove")}
          </button>
        </div>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-ink-2">
          <dt>{t("coupon.price")}</dt>
          <dd>{money(quote.priceHalalas)}</dd>
          <dt>{coupon.percentOff ? t("coupon.discountPercent", { percent: coupon.percentOff }) : t("coupon.discount")}</dt>
          <dd>{money(quote.discountHalalas)}</dd>
          <dt className="font-semibold text-ink">{t("coupon.total")}</dt>
          <dd className="font-semibold text-ink">{money(quote.totalHalalas)}</dd>
        </dl>
        {/* A code that was refused while the Account's own Coupon was applied: both are said. */}
        {reason && typed ? <p role="alert" className="mt-3 text-sm font-semibold text-error">{t(`coupon.reasons.${reason}`)}</p> : null}
      </div>
    );
  }

  const refused = reason !== null && value === typed;
  const sendable = isSendableCode(value);
  return (
    <form
      aria-busy={pending}
      className="mt-5 border-t border-line pt-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (sendable && !pending) go(checkoutHref(planId, courseId, { code: value }));
      }}
    >
      <FieldLabel htmlFor={`${uid}-code`} hint={t("coupon.hint")}>{t("coupon.label")}</FieldLabel>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <TextField
            id={`${uid}-code`}
            name="code"
            dir="ltr"
            value={value}
            maxLength={COUPON_CODE_MAX}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            invalid={refused}
            aria-describedby={refused ? `${uid}-reason` : undefined}
            onChange={(event) => setValue(typedCode(event.target.value))}
          />
        </div>
        <button
          type="submit"
          disabled={!sendable || pending}
          className="mt-2 inline-flex h-14 items-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t("coupon.apply")}
        </button>
      </div>
      {refused ? <div role="alert"><ErrorText id={`${uid}-reason`}>{t(`coupon.reasons.${reason}`)}</ErrorText></div> : null}
    </form>
  );
}
