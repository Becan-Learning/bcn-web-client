"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { checkoutHref } from "@/lib/plans/course-param";
import { formatPrice } from "@/lib/plans/view";
import type { CouponRequest } from "@/lib/checkout/coupon";
import type { StartRefusal } from "@/lib/checkout/client";
import { formOptions, initiatePayment, type MoyasarFormOptions } from "@/lib/checkout/form-options";
import type { CheckoutQuote } from "@/lib/checkout/schema";
import { lateImport } from "@/lib/session/late-load";
import { reloadPage } from "@/lib/session/reload-page";
import { useCheckoutDocument } from "./checkout-document";
import { CoveredNotice } from "./covered-notice";
import { Notice, noticeActionClass } from "./notice";
import "./moyasar-form.css";

/* The payment fields: Moyasar's Payment Form (`moyasar-payment-form` 2.3.3, bundled with our build, never from a CDN), mounted into the card below once the document is known to be a payment page.

   What the form does and what this page does around it (the proof: workspace issue 98):
   - Pressing Pay runs `on_initiating`, which asks the backend to start a Payment and hands the form its intent (`initiatePayment`). A refusal stops the form and the page says why, below the card.
   - The form then sends the card straight to Moyasar. A card that needs 3-D Secure leaves for its bank and comes back to `/checkout/result?payment=<id>`; an in-page result goes there too. This page
     confirms nothing: `on_completed` is not set (it runs before the redirect, with the payment still unfinished), and the result page asks the backend.
   - The form shows the amount it is given, which is the quote's total, so the quote is also what the student read above.

   The quote lives in the server render; a new quote (another Course) is a new `key` from the page, so the form is built again and never holds an old amount. */

type Moyasar = { init: (options: MoyasarFormOptions) => void };

/** What the page tells the student after starting was refused, and the words (`Checkout.start.*`). `covered` has its own card. */
type Problem = StartRefusal | "price-changed";
const WORDS = { unavailable: "unavailable", "signed-out": "signedOut", busy: "busy", gateway: "gateway", network: "network", failed: "failed", coupon: "coupon", "price-changed": "priceChanged" } as const;

/** The refusals after which the form is of no use until the page is reloaded or the student leaves. The others leave the form in place for another try. */
const TERMINAL = new Set<Problem>(["covered", "unavailable", "signed-out", "price-changed", "coupon"]);

export function PaymentForm({ quote, coupon = {}, language }: { quote: CheckoutQuote; coupon?: CouponRequest; language: "ar" | "en" }) {
  const t = useTranslations("Checkout");
  const documentState = useCheckoutDocument();
  const container = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);

  /* The form is built once per quote: the effect depends on the quote's values, not on the object, so a refresh of the page (a new object, the same quote) does not rebuild it and clear what the student typed. */
  const quoteKey = [quote.kind, quote.plan.id, quote.course?.id, quote.totalHalalas, quote.currency, quote.publishableKey, quote.coupon?.code, coupon.code, coupon.withoutCoupon].join("|");
  useEffect(() => {
    const element = container.current;
    if (documentState !== "ready" || !element) return;
    let cancelled = false;
    setLoad("loading");
    lateImport("the payment form", () => import("moyasar-payment-form"))
      .then((module_) => {
        if (cancelled) return;
        const Moyasar = ((module_ as { default?: Moyasar }).default ?? module_) as Moyasar;
        Moyasar.init(
          formOptions({
            element,
            quote,
            language,
            origin: window.location.origin,
            onInitiating: async () => {
              setProblem(null);
              return initiatePayment({
                quote,
                language,
                coupon,
                origin: window.location.origin,
                report: (report) => {
                  if (report.kind === "refused") setProblem(report.reason);
                  else if (report.kind === "price-changed") setProblem("price-changed");
                },
              });
            },
          }),
        );
        setLoad("ready");
      })
      .catch(() => {
        if (!cancelled) setLoad("failed");
      });
    return () => {
      cancelled = true;
      element.replaceChildren();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `quoteKey` stands for the quote's values (see above)
  }, [documentState, attempt, quoteKey, language]);

  if (problem === "covered") return <CoveredNotice />;

  const total = t("amount", { amount: formatPrice(quote.totalHalalas / 100) });
  const signInHref = `/sign-in?${new URLSearchParams({ next: checkoutHref(quote.plan.id, quote.course?.id, coupon) })}`;
  const terminal = problem !== null && TERMINAL.has(problem);

  return (
    <section aria-labelledby="pay-title" className="mt-10">
      <h2 id="pay-title" className="text-lg font-bold text-ink">{t("payTitle")}</h2>
      <p className="mt-2 leading-base text-ink-2">{t(quote.kind === "upgrade" ? "payHintUpgrade" : "payHint", { amount: total })}</p>
      <p className="mt-1 text-sm font-semibold text-ink-2">{t("payMethods")}</p>

      {/* Hidden, never unmounted: the form keeps its fields while a notice is up, so a transient refusal (a dropped connection) costs the student nothing typed. A terminal one hides it, because pressing Pay again would only be refused. */}
      <div className={`mt-4 rounded-xl border border-line bg-surface p-4 ${terminal ? "hidden" : ""}`}>
        <div ref={container} data-testid="payment-form" />
        {load === "loading" ? <p role="status" className="leading-base text-ink-2">{t("formLoading")}</p> : null}
        {load === "failed" ? (
          <div role="alert" className="flex flex-col items-start gap-3 leading-base text-ink-2">
            <p>{t("formFailed")}</p>
            <button type="button" className={noticeActionClass} onClick={() => setAttempt((n) => n + 1)}>{t("formRetry")}</button>
          </div>
        ) : null}
      </div>

      {problem ? (
        <div className="mt-4">
          <Notice alert>
            <p>{t(`start.${WORDS[problem as keyof typeof WORDS]}`)}</p>
            {problem === "price-changed" || problem === "coupon" ? <button type="button" className={noticeActionClass} onClick={reloadPage}>{t("start.reload")}</button> : null}
            {problem === "signed-out" ? <Link href={signInHref} className={noticeActionClass}>{t("start.signIn")}</Link> : null}
          </Notice>
        </div>
      ) : null}

      <p className="mt-4 text-sm leading-base text-ink-2">{t("secureNote")}</p>
    </section>
  );
}
