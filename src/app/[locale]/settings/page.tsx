import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { ArrowForward } from "@/components/becan/icons";
import { Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { SETTINGS_SECTIONS } from "./shell";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";
import { SignOut } from "./sign-out";

export async function generateMetadata({ params }: PageProps<"/[locale]/settings">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("metadataTitle") };
}

/* The settings index — it is the very "list of sections on mobile" that the
   brief asks for, and on desktop it becomes a sticky side column inside each section. */

export default async function SettingsIndexPage(props: PageProps<"/[locale]/settings">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await requireAccount(locale, accountReturnPath("/settings", await props.searchParams));
  const t = await getTranslations("Settings");

  return (
    <PageShell>
      <SiteHeader />

      <Section className="pt-10 pb-16 md:pt-14">
        <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
          {t("title")}
        </h1>

        <ul className="mt-8 grid max-w-page gap-3 md:grid-cols-2">
          {SETTINGS_SECTIONS.map((s) => (
            <li key={s.id}>
              <Link
                href={s.href}
                className="flex min-h-16 items-center justify-between gap-4 rounded-xl border border-line bg-surface p-5"
              >
                <span>
                  <span className="block font-semibold text-ink">
                    {t(s.id)}
                  </span>
                  <span className="mt-1 block text-sm text-ink-2">
                    {t(`${s.id}Hint`)}
                  </span>
                </span>

                {/* The arrow points to the end of the line — left in RTL */}
                <ArrowForward className="h-4 w-4 shrink-0 text-ink-2" />
              </Link>
            </li>
          ))}
        </ul>
        <SignOut />
      </Section>
    </PageShell>
  );
}
