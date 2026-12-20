import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { z } from "zod";
import { PageShell, Section, SiteHeader } from "@/components/becan/kit";
import { routing } from "@/i18n/routing";
import { ResultView } from "./result-view";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout/result">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Checkout.result" });
  return { title: t("metadataTitle"), robots: { index: false } };
}

/* Where Moyasar returns the browser after 3-D Secure, and where the form goes after an in-page result: `/checkout/result?payment=<our Payment id>`. The id is the only thing read from the URL.
   Moyasar adds `id`, `status` and `message` to it, and none is read: what happened comes from the backend's confirm (`result-view.tsx`), which asks Moyasar itself.

   The page is dynamic (it reads `searchParams`), which its Content Security Policy needs: the nonce exists only per request (`proxy.ts`). */
export default async function CheckoutResultPage(props: PageProps<"/[locale]/checkout/result">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const search = await props.searchParams;
  const t = await getTranslations("Checkout.result");
  const raw = Array.isArray(search.payment) ? search.payment[0] : search.payment;
  /* Anything that is not a Payment id is a link to nothing: the page says so without asking the backend. */
  const paymentId = z.uuid().safeParse(raw).success ? (raw as string) : null;

  return (
    <PageShell withFooter>
      <SiteHeader minimal />
      <Section className="pt-10 pb-16 md:pt-14">
        <div className="mx-auto w-full max-w-[34rem]">
          <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">{t("title")}</h1>
          {/* Announces each new state to a screen reader. */}
          <div className="mt-8" aria-live="polite">
            <ResultView paymentId={paymentId} />
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
