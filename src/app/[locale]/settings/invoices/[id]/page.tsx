import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";

/* No invoice yet — payment is a stand-in until a gateway is available, so every invoice number does not exist.
   It stays protected by the account so a visitor cannot tell the difference between the two pages. */

export default async function InvoicePage(
  props: PageProps<"/[locale]/settings/invoices/[id]">,
) {
  const { locale, id } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  await requireAccount(locale, accountReturnPath(`/settings/invoices/${id}`, await props.searchParams));
  notFound();
}
