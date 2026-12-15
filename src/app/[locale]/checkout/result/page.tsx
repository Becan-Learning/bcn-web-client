import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import {
  GhostButton,
  PrimaryButton,
  QuietLink,
  Section,
} from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { getPlans } from "@/lib/plans/server";
import { planById } from "@/lib/plans/view";
import { whatsappHref } from "@/lib/data/support";
import { WhatsappIcon } from "@/components/becan/icons";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout/result">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Checkout.Result" });
  return { title: t("metadataTitle") };
}

/* P3 — payment result.

   Three states, previewed with `?s=`. All follow the generic error-screen rule:
   **what happened · why · what to do now** — the third part is an acceptance
   condition, so a screen with no possible action is rejected.

   A failure states a **specific reason**, not "something went wrong": the student cannot fix
   what they do not know. In production the reason comes from the gateway, and it is previewed here with `?r=`.

   **Payment is a stand-in until a gateway is available**, so success here is a thank-you, not an upgrade: we say
   explicitly that direct payment on the platform is not available now, and we refer them to customer support on
   WhatsApp to complete the subscription (the primary amber, with a ready-made message containing the plan name
   if it is known), and reassure them that nothing was charged and their plan is unchanged. "Browse courses"
   is outlined. The failure and pending states are reached only by someone who types `?s=` themselves.

   The page is open to a visitor. The plan is read from the server; if it is missing or
   cannot be read, the thank-you stays without a plan name. */

const STATES = ["success", "failed", "pending"] as const;
type ResultState = (typeof STATES)[number];

const isState = (v: unknown): v is ResultState =>
  typeof v === "string" && (STATES as readonly string[]).includes(v);

/* The rejection reasons that arrive from the payment gateways — each with its possible action.
   `unknown` is not "something went wrong": it says what is known and refers to the bank. */
const REASONS = {
  declined: {
    why: "declinedWhy",
    fix: "declinedFix",
  },
  funds: {
    why: "fundsWhy",
    fix: "fundsFix",
  },
  expired: {
    why: "expiredWhy",
    fix: "expiredFix",
  },
  online: {
    why: "onlineWhy",
    fix: "onlineFix",
  },
} as const;

const FALLBACK = REASONS.declined;

export default async function ResultPage(props: PageProps<"/[locale]/checkout/result">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const sp = await props.searchParams;
  const rawState = Array.isArray(sp.s) ? sp.s[0] : sp.s;
  const rawPlan = Array.isArray(sp.plan) ? sp.plan[0] : sp.plan;
  const rawReason = Array.isArray(sp.r) ? sp.r[0] : sp.r;

  const state: ResultState = isState(rawState) ? rawState : "success";
  const plans = await getPlans();
  const found = plans.ok ? planById(plans.plans, rawPlan ?? "") : undefined;
  /* The free plan is not paid for: it is not named here. */
  const plan = found && found.price > 0 ? found : undefined;
  const reason = Object.hasOwn(REASONS, rawReason ?? "") ? REASONS[rawReason as keyof typeof REASONS] : FALLBACK;

  return (
    <PageShell withFooter>
      <SiteHeader minimal />

      <Section className="pt-12 pb-16 md:pt-16">
        <div className="mx-auto w-full max-w-[34rem]">
          {state === "success" ? (
            <Success plan={plan ? localize(plan.name, locale) : null} />
          ) : state === "failed" ? (
            <Failed planId={plan?.id ?? null} reason={reason} />
          ) : (
            <Pending />
          )}
        </div>
      </Section>
    </PageShell>
  );
}

/* ————— Success ————— */

async function Success({ plan }: { plan: string | null }) {
  const t = await getTranslations("Checkout.Result");
  return (
    <div>
      <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
        {t("successTitle")}
      </h1>

      <p className="mt-4 leading-base font-semibold text-ink">{t("successDirect")}</p>
      <p className="mt-3 leading-base text-ink-2">
        {plan ? t("successContactPlan", { plan }) : t("successContact")}
      </p>
      <p className="mt-3 leading-base text-ink-2">{t("successNothing")}</p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        {/* The first action — the only amber on the screen. An external link, so not `PrimaryButton` (which goes through the localized `Link`). */}
        <a
          href={whatsappHref(plan ? t("whatsappMessagePlan", { plan }) : t("whatsappMessage"))}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-pill bg-pressable px-8 text-lg font-semibold text-on-pressable transition-transform duration-200 hover:-translate-y-1 hover:shadow-lift sm:w-fit"
        >
          <WhatsappIcon className="h-6 w-6" />
          {t("whatsapp")}
        </a>

        <GhostButton href="/courses" className="w-full sm:w-fit">
          {t("browse")}
        </GhostButton>
      </div>

      <div className="mt-6">
        <QuietLink href="/plans">{t("backToPlans")}</QuietLink>
      </div>
    </div>
  );
}

/* ————— Failure ————— */

async function Failed({
  planId,
  reason,
}: {
  planId: string | null;
  reason: (typeof REASONS)[keyof typeof REASONS];
}) {
  const t = await getTranslations("Checkout.Result");
  /* Without a known plan there is no payment link for it: they go back to the plans to choose. */
  const retryHref = planId ? `/checkout?plan=${encodeURIComponent(planId)}` : "/plans";
  return (
    <div>
      {/* What happened */}
      <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
        {t("failedTitle")}
      </h1>

      {/* Why — a specific reason, and red only for the error meaning */}
      <p className="mt-4 text-lg font-semibold text-error">{t(reason.why)}</p>

      {/* What to do now */}
      <p className="mt-3 leading-base text-ink-2">{t(reason.fix)}</p>

      <p className="mt-4 leading-base text-ink-2">
        {t("unchanged")}
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <PrimaryButton
          href={retryHref}
          className="w-full sm:w-fit"
        >
          {t("retry")}
        </PrimaryButton>

        <GhostButton href={retryHref}>
          {t("anotherMethod")}
        </GhostButton>
      </div>

      <p className="mt-6 text-sm text-ink-2">
        {t.rich("help", { contact: (chunks) => <Link href="/contact" className="font-semibold text-pressable underline underline-offset-4">{chunks}</Link> })}
      </p>
    </div>
  );
}

/* ————— Pending ————— */

async function Pending() {
  const t = await getTranslations("Checkout.Result");
  return (
    <div>
      {/* What happened · why — no error color: this is not an error state */}
      <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
        {t("pendingTitle")}
      </h1>

      <p className="mt-4 leading-base text-ink-2">
        {t("pendingBody")}
      </p>

      {/* What to do now — what they can do with their current plan, not an empty wait */}
      <section className="mt-8 rounded-xl bg-tint-amber p-5">
        <h2 className="text-lg font-bold text-ink">{t("continueTitle")}</h2>
        <p className="mt-2 leading-base text-ink-2">
          {t("pendingDefault")}
        </p>
      </section>

      <PrimaryButton href="/home" className="mt-6 w-full sm:w-fit">
        {t("home")}
      </PrimaryButton>

      <div className="mt-6">
        <QuietLink href="/settings/subscription">{t("status")}</QuietLink>
      </div>
    </div>
  );
}
