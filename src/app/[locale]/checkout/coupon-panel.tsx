"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { COUPON_CODE_MAX, isSendableCode, typedCode, type CouponReason } from "@/lib/checkout/coupon";
import { useRouter } from "@/i18n/navigation";
import { checkoutHref } from "@/lib/plans/course-param";

/* The discount code of a purchase (web ticket 157; never rendered for an Upgrade, which takes none). Both pieces live in the order summary, which is a dark surface.

   - `CouponPanel`, under the total. **No Coupon applied**: a quiet "Have a discount code?" that opens a field (it lowercases what is typed and keeps only English letters and digits) in place. It starts open when the page was
     opened with a code the backend refused, so the reason is already on screen. Apply reloads the page's own URL with `code=<code>`: the quote is read on the server with that code, so the rows above are the backend's, and a
     refused code comes back as `reason` with the price unchanged. A refused code never blocks paying. **A Coupon applied**: the summary's rows show it, so there is nothing to type and the panel only says why a *typed* code
     was refused beside the applied one (a bad link code while the Account's own Coupon applies).
   - `CouponRemove`, in the discount row. It reloads the URL with `withoutCoupon=true`, so no Coupon is applied at all (the Account's own does not come back).
   The browser never works out a discount: every number in the summary is the quote's. */

export type CouponPanelProps = {
  planId: string;
  courseId: string | null;
  /** A Coupon is applied: the summary's rows show it */
  applied: boolean;
  /** The code the page was opened with (the field's starting value, and the one `reason` is about) */
  typed: string;
  /** Why `typed` was not applied */
  reason: CouponReason | null;
};

/** The quiet buttons of the dark summary: no amber, and the outline is the surface's own line. */
const fieldClass = "mt-2 h-12 w-full rounded-xl border bg-surface px-4 text-ink placeholder:text-ink-2";
const outlineButtonClass = "inline-flex h-12 shrink-0 items-center justify-center rounded-pill border border-ink-2 px-5 font-semibold text-ink hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50";

export function CouponPanel({ planId, courseId, applied, typed, reason }: CouponPanelProps) {
  const t = useTranslations("Checkout");
  const uid = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(typed);
  const refusedAtStart = reason !== null && typed !== "";
  const [open, setOpen] = useState(refusedAtStart);
  const field = useRef<HTMLInputElement>(null);
  /* Focus goes to the field only when the student opened it, never when it starts open (that would scroll the page to it). */
  const opened = useRef(false);
  useEffect(() => {
    if (open && opened.current) field.current?.focus();
  }, [open]);

  if (applied) {
    /* A code that was refused while the Account's own Coupon was applied: both are said. */
    return reason && typed ? <p role="alert" className="mt-4 text-sm font-semibold text-error">{t(`coupon.reasons.${reason}`)}</p> : null;
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          opened.current = true;
          setOpen(true);
        }}
        className="mt-3 inline-flex min-h-11 items-center text-ink-2 underline underline-offset-4 hover:text-ink"
      >
        {t("coupon.toggle")}
      </button>
    );
  }

  const refused = reason !== null && value === typed;
  const sendable = isSendableCode(value);
  const go = (href: string) => startTransition(() => router.replace(href, { scroll: false }));
  return (
    <form
      aria-busy={pending}
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (sendable && !pending) go(checkoutHref(planId, courseId, { code: value }));
      }}
    >
      <label htmlFor={`${uid}-code`} className="block">
        <span className="text-sm font-semibold text-ink">{t("coupon.fieldLabel")}</span>
        <span className="mt-1 block text-xs text-ink-2">{t("coupon.hint")}</span>
      </label>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <input
            ref={field}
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
            aria-invalid={refused || undefined}
            aria-describedby={refused ? `${uid}-reason` : undefined}
            className={`${fieldClass} ${refused ? "border-error" : "border-line"}`}
            onChange={(event) => setValue(typedCode(event.target.value))}
          />
        </div>
        <button type="submit" disabled={!sendable || pending} className={`mt-2 ${outlineButtonClass}`}>
          {t("coupon.apply")}
        </button>
      </div>
      {refused ? (
        <p id={`${uid}-reason`} role="alert" className="mt-2 text-sm font-semibold text-error">{t(`coupon.reasons.${reason}`)}</p>
      ) : null}
    </form>
  );
}

/** Remove, in the discount row: asks for no Coupon at all. */
export function CouponRemove({ planId, courseId, code }: { planId: string; courseId: string | null; code: string }) {
  const t = useTranslations("Checkout");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending}
      aria-label={t("coupon.removeLabel", { code })}
      onClick={() => startTransition(() => router.replace(checkoutHref(planId, courseId, { withoutCoupon: true }), { scroll: false }))}
      className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4 hover:text-ink-2 disabled:opacity-50"
    >
      {t("coupon.remove")}
    </button>
  );
}
