import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { QuietLink, Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";

export async function generateMetadata({ params }: PageProps<"/[locale]/maintenance">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Maintenance" });
  return { title: t("metadataTitle") };
}

/* E4 — maintenance.

   **The expected return time as a clock hour, not «قريبًا» ("soon")**: a
   student studying the night before an exam needs to decide — wait, or
   study another way. «قريبًا» does not let them decide.

   The hour is fixed, not computed from `new Date()`: computing it at
   render time differs between the server and the browser, which breaks
   hydration (a pitfall recorded in STATE). In production it comes from the
   maintenance panel itself. */

export default async function MaintenancePage(props: PageProps<"/[locale]/maintenance">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Maintenance");

  return (
    <PageShell withFooter>
      <SiteHeader minimal />

      <Section className="pt-12 pb-16 md:pt-16">
        <div className="max-w-measure">
          {/* What happened */}
          <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
            {t("title")}
          </h1>

          {/* Why */}
          <p className="mt-4 leading-base text-ink-2">
            {t("body")}
          </p>

          {/* One prominent number: when it returns — as a clock hour, not «قريبًا» */}
          <p className="mt-8 text-sm font-semibold text-ink-2">{t("backLabel")}</p>
          <p className="font-display text-5xl leading-tight font-bold text-ink md:text-6xl">
            {t("backAt")}
          </p>
          <p className="mt-2 text-ink-2">{t("backIn")}</p>

          {/* What to do now */}
          <div className="mt-8 flex flex-col items-start">
            <QuietLink href="/status">{t("status")}</QuietLink>
            <QuietLink href="/contact">{t("contact")}</QuietLink>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
