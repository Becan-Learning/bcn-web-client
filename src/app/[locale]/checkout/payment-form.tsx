"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LockIcon } from "@/components/becan/icons";
import { Link } from "@/i18n/navigation";
import { checkoutHref } from "@/lib/plans/course-param";
import { formatPrice } from "@/lib/plans/view";
import type { CouponRequest } from "@/lib/checkout/coupon";
import type { StartRefusal } from "@/lib/checkout/client";
import { applePayOffered } from "@/lib/checkout/apple-pay";
import { formOptions, initiatePayment, type MoyasarFormOptions } from "@/lib/checkout/form-options";
import type { CheckoutQuote } from "@/lib/checkout/schema";
import { lateImport } from "@/lib/session/late-load";
import { reloadPage } from "@/lib/session/reload-page";
import { useCheckoutDocument } from "./checkout-document";
import { CoveredNotice } from "./covered-notice";
import { Notice, noticeActionClass } from "./notice";
import { StepHeading } from "./step-heading";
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

/** A block where the form will arrive: not the shared `Skeleton`, whose file reads the server's translations and cannot enter a client bundle. */
function Block({ className }: { className: string }) {
  return <div aria-hidden="true" className={`rounded-md bg-tint-aubergine motion-safe:animate-pulse ${className}`} />;
}

/** The card networks the form takes, as the chips above it say (text only: no logos). */
const NETWORKS = ["mada", "visa", "mastercard"] as const;

/* Not a subscription: the answer does not change while the page is open. `useSyncExternalStore` gives the server render and hydration `null`, then the device's answer. */
const noSubscription = () => () => {};
const serverApplePay = (): boolean | null => null;

/** A Latin name inside Arabic text keeps its own direction. */
const ltrRun = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;

/** The refusals after which the form is of no use until the page is reloaded or the student leaves. The others leave the form in place for another try. */
const TERMINAL = new Set<Problem>(["covered", "unavailable", "signed-out", "price-changed", "coupon"]);

export function PaymentForm({ quote, coupon = {}, language, step = null }: { quote: CheckoutQuote; coupon?: CouponRequest; language: "ar" | "en"; step?: number | null }) {
  const t = useTranslations("Checkout");
  const documentState = useCheckoutDocument();
  const container = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  /* Whether this browser has Apple Pay built in: known only on the device, so the server render and hydration say `null` and the device's answer comes right after. The form is built with this
     same value, so the texts never promise a button the form does not draw. `null` until known; the form waits for it. */
  const applePay = useSyncExternalStore(noSubscription, applePayOffered, serverApplePay);

  /* The form is built once per quote: the effect depends on the quote's values, not on the object, so a refresh of the page (a new object, the same quote) does not rebuild it and clear what the student typed. */
  const quoteKey = [quote.kind, quote.plan.id, quote.course?.id, quote.totalHalalas, quote.currency, quote.publishableKey, quote.coupon?.code, coupon.code, coupon.withoutCoupon].join("|");
  useEffect(() => {
    const element = container.current;
    if (documentState !== "ready" || !element || applePay === null) return;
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
            applePay,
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
  }, [documentState, attempt, quoteKey, language, applePay]);

  if (problem === "covered") return <CoveredNotice />;

  const total = t("amount", { amount: formatPrice(quote.totalHalalas / 100) });
  const signInHref = `/sign-in?${new URLSearchParams({ next: checkoutHref(quote.plan.id, quote.course?.id, coupon) })}`;
  const terminal = problem !== null && TERMINAL.has(problem);

  return (
    <section aria-labelledby="pay-title">
      <StepHeading id="pay-title" step={step}>{applePay ? t.rich("payTitleApplePay", { ltr: ltrRun }) : t("payTitle")}</StepHeading>
      <p className="mt-3 leading-base text-ink-2">{t(quote.kind === "upgrade" ? "payHintUpgrade" : "payHint", { amount: total })}</p>

      {/* Hidden, never unmounted: the form keeps its fields while a notice is up, so a transient refusal (a dropped connection) costs the student nothing typed. A terminal one hides it, because pressing Pay again would only be refused. */}
      <div className={`mt-5 rounded-xl border border-line bg-surface p-5 shadow-soft md:p-6 ${terminal ? "hidden" : ""}`}>
        <ul aria-label={t("networksLabel")} className="mb-5 flex flex-wrap items-center gap-2">
          {(applePay ? (["applepay", ...NETWORKS] as const) : NETWORKS).map((network) => (
            <li key={network} dir="ltr" className="rounded-pill border border-line px-3 py-1 text-xs font-semibold text-ink-2">{t(`networks.${network}`)}</li>
          ))}
        </ul>
        {applePay ? <p className="mb-5 leading-base text-ink-2">{t.rich("applePayLine", { ltr: ltrRun })}</p> : null}
        <div ref={container} data-testid="payment-form" />
        {load === "loading" ? (
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">{t("formLoading")}</span>
            <Block className="h-12" />
            <div className="grid grid-cols-2 gap-4"><Block className="h-12" /><Block className="h-12" /></div>
            <Block className="h-14 rounded-pill" />
            <p aria-hidden="true" className="text-sm text-ink-2">{t("formLoading")}</p>
          </div>
        ) : null}
        {load === "failed" ? (
          <div role="alert" className="flex flex-col items-start gap-4 leading-base text-ink-2">
            <p>{t("formFailed")}</p>
            <button type="button" className={noticeActionClass} onClick={() => setAttempt((n) => n + 1)}>{t("formRetry")}</button>
          </div>
        ) : null}
      </div>

      {problem ? (
        <div className="mt-5">
          <Notice
            alert
            actions={
              problem === "price-changed" || problem === "coupon" ? (
                <button type="button" className={noticeActionClass} onClick={reloadPage}>{t("start.reload")}</button>
              ) : problem === "signed-out" ? (
                <Link href={signInHref} className={noticeActionClass}>{t("start.signIn")}</Link>
              ) : undefined
            }
          >
            <p>{t(`start.${WORDS[problem as keyof typeof WORDS]}`)}</p>
          </Notice>
        </div>
      ) : null}

      <p className="mt-5 flex items-start gap-2 text-sm leading-base text-ink-2">
        <LockIcon className="mt-1 h-4 w-4 shrink-0" />
        {t("secureNote")}
      </p>
    </section>
  );
}
