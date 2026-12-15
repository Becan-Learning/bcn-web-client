import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { getEnrollments } from "@/lib/courses/server";
import { HomeView } from "./home-view";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getAllowance } from "@/lib/allowance/server";
import { usedUpQuota } from "@/lib/allowance/presentation";
import { markHandled } from "@/lib/backend/backend-outage";

export async function generateMetadata({ params }: PageProps<"/[locale]/home">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Home" });
  return { title: t("metadataTitle") };
}

/* Screen 8 — the `/home` dashboard.
   Now limited to enrolled courses. */
export default async function HomePage(props: PageProps<"/[locale]/home">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  /* The two reads do not wait for the account (the middleware guarantees the cookie exists), so they start with it; the account is awaited first so that the redirect of a non-enrolled student comes before them. */
  const accountRead = markHandled(requireAccount(locale, accountReturnPath("/home", await props.searchParams)));
  const enrollmentsRead = markHandled(getEnrollments());
  const allowanceRead = markHandled(getAllowance());
  const { user: account } = await accountRead;

  /* Failing to read the courses or the limits is an intentional degradation (the `loadError` message and no limits block); failing to read the account throws. */
  const [enrollments, allowance] = await Promise.all([enrollmentsRead, allowanceRead]);
  return <HomeView name={account.name} enrollments={enrollments.ok ? enrollments.data : null}
    quota={usedUpQuota(allowance.ok ? allowance.data : null)} />;
}
