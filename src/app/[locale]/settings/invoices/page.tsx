import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { SettingsCard, SettingsShell } from "../_shell";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";

export async function generateMetadata({ params }: PageProps<"/[locale]/settings/invoices">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Settings.Invoices" });
  return { title: t("metadataTitle") };
}

/* P5 — invoices.

   There are no invoices yet: payment is a stand-in until a gateway is available, and nothing is charged. So the page is
   an honest empty state, with no display data that suggests payments that did not happen. When the
   gateway is available, the list and the single invoice are built from the server
   (the net and the tax from `breakdown` in `src/lib/plans/view.ts`).

   ⚠️ The e-invoicing requirements (ZATCA) — the tax number, the QR code, the
   approved invoice format — need the accountant's confirmation, not the design's guesswork. */

export default async function InvoicesPage(props: PageProps<"/[locale]/settings/invoices">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await requireAccount(locale, accountReturnPath("/settings/invoices", await props.searchParams));
  const t = await getTranslations("Settings.Invoices");

  return (
    <SettingsShell active="invoices" title={t("title")} lede={t("lede")}>
      <SettingsCard title={t("emptyTitle")}>
        <p className="mt-2 max-w-measure leading-base text-ink-2">
          {t("emptyBody")}
        </p>
      </SettingsCard>
    </SettingsShell>
  );
}
