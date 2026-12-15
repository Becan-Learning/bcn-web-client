import { getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { getEnrollments } from "@/lib/courses/server";
import { HomeView } from "./home-view";
import { requireAccount } from "@/lib/auth/session";
import { accountReturnPath } from "@/lib/auth/next-path";
import { markHandled } from "@/lib/backend/backend-outage";

export async function generateMetadata({ params }: PageProps<"/[locale]/home">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Home" });
  return { title: t("metadataTitle") };
}

/* Screen 8 — the `/home` dashboard: the courses the student holds (opening a Session in a Course adds it). */
export default async function HomePage(props: PageProps<"/[locale]/home">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  /* The read does not wait for the account (the middleware guarantees the cookie exists), so it starts with it. */
  const accountRead = markHandled(requireAccount(locale, accountReturnPath("/home", await props.searchParams)));
  const enrollmentsRead = markHandled(getEnrollments());
  const { user: account } = await accountRead;

  /* Failing to read the courses is an intentional degradation (the `loadError` message); failing to read the account throws. */
  const enrollments = await enrollmentsRead;
  return <HomeView name={account.name} enrollments={enrollments.ok ? enrollments.data : null} />;
}
