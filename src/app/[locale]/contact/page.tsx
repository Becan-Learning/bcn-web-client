import { localize } from "@/i18n/localized";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { PrimaryButton, QuietLink, Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { ContactForm } from "./contact-form";
import { HOURS, WHATSAPP_SHOWN, whatsappHref } from "@/lib/data/support";

/* H2 — contact us.

   **WhatsApp first as the primary button**, with the form as a fallback —
   not the other way around: the Saudi student messages on WhatsApp, and
   forcing them into an email form means they will not message at all.

   **Reply hours are stated explicitly** and there is no «24/7» promise: a
   promise that is not kept costs more trust than the promise itself gains.

   The number and the reply hours live in `./support` — one source shared
   with the floating WhatsApp button on every page. */

export async function generateMetadata({ params }: PageProps<"/[locale]/contact">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Contact" });
  return { title: t("metadataTitle"), description: t("metadataDescription") };
}

export default async function ContactPage(props: PageProps<"/[locale]/contact">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Contact");

  return (
    <PageShell withFooter>
      <SiteHeader />

      <Section className="pt-10 pb-16 md:pt-14">
        <div className="max-w-measure">
          <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
            {t("title")}</h1>
          <p className="mt-3 leading-base text-ink-2">
            {t("intro")}</p>

          {/* The first action — the only amber on the screen */}
          <PrimaryButton
            href={whatsappHref(t("whatsappContext"))}
            className="mt-7 w-full sm:w-fit"
          >
            {t("whatsapp")}</PrimaryButton>

          <p className="mt-3 text-sm text-ink-2">
            <span dir="ltr">{WHATSAPP_SHOWN}</span>
          </p>

          {/* Reply hours — explicit, not a general promise */}
          <dl className="mt-8 flex flex-col gap-3">
            {HOURS.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line pt-3 first:border-0 first:pt-0"
              >
                <dt className="font-semibold text-ink">{localize(h.channel, locale)}</dt>
                <dd className="text-ink-2">
                  {t("replyHours", { when: localize(h.when, locale), reply: localize(h.reply, locale) })}
                </dd>
              </div>
            ))}
          </dl>

          <p className="mt-6 leading-base text-ink-2">
            {t.rich("beforeContact", {
              faq: (chunks) => <Link href="/faq" className="font-semibold text-pressable underline underline-offset-4">{chunks}</Link>,
              status: (chunks) => <Link href="/status" className="font-semibold text-pressable underline underline-offset-4">{chunks}</Link>,
            })}
          </p>

          <div className="mt-12">
            <h2 className="text-xl font-bold text-ink md:text-2xl">
              {t("formTitle")}</h2>
            <p className="mt-2 leading-base text-ink-2">
              {t("formBody")}</p>

            <div className="mt-6">
              <ContactForm />
            </div>
          </div>

          <div className="mt-10">
            <QuietLink href="/faq">{t("faq")}</QuietLink>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
