import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { SettingsShell } from "../_shell";
import { DataView } from "./data-view";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";

export async function generateMetadata({ params }: PageProps<"/[locale]/settings/data">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Settings.Data" });
  return { title: t("metadataTitle") };
}

/* S4 — your data.

   ⚠️ The Saudi Personal Data Protection Law (PDPL) gives the user specific
   rights of access, correction and deletion, with execution periods — the wording and periods here
   need review by the legal advisor before publishing. */

export default async function DataPage(props: PageProps<"/[locale]/settings/data">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await requireAccount(locale, accountReturnPath("/settings/data", await props.searchParams));
  const t = await getTranslations("Settings.Data");

  return (
    <SettingsShell
      active="data"
      title={t("title")}
      lede={t("lede")}
    >
      <DataView />
    </SettingsShell>
  );
}
