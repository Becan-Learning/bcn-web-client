"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { requireAccount } from "@/lib/auth/session";

export async function retryAccountInstitutions() {
  const locale = (await getLocale()) === "en" ? "en" : "ar";
  await requireAccount(locale, "/settings/account");
  /* Refreshing the router alone does not invalidate the catalog copy cached on the server. */
  revalidatePath("/[locale]/settings/account", "page");
}
