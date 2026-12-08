import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import type { Metadata } from "next";
import { SettingsCard, SettingsShell } from "../_shell";
import { DeleteForm } from "./delete-form";
import { requireAccount } from "@/lib/auth/session";
import { markHandled } from "@/lib/auth/backend-outage";
import { accountReturnPath } from "@/lib/auth/next-path";
import { getAllowance } from "@/lib/allowance/server";
import { formatRenewalDate } from "@/lib/allowance/format";
import { getPlans } from "@/lib/plans/server";
import { currentPaidPlan } from "@/lib/plans/view";

export async function generateMetadata({ params }: PageProps<"/[locale]/settings/delete">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Settings.Delete" });
  return { title: t("metadataTitle") };
}

/* تسبق آثار الحذف التأكيد حتى يبني الطالب قراره على معرفة. */

const DELETED = [
  "deletedAccount",
  "deletedSessions",
  "deletedEnrollments",
  "deletedAudio",
] as const;

const KEPT = [
  "keptInvoices",
  "keptStats",
] as const;

export default async function DeletePage(props: PageProps<"/[locale]/settings/delete">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const sp = await props.searchParams;
  /* القراءتان لا تنتظران الحساب (الوسيط ضمن وجود الكوكي) فتبدآن معه؛ والحساب يُنتظر أولًا ليسبق تحويلُ غير المسجَّل. */
  const accountRead = markHandled(requireAccount(locale, accountReturnPath("/settings/delete", sp)));
  const allowanceRead = markHandled(getAllowance());
  const plansRead = markHandled(getPlans());
  await accountRead;
  const googleError = (Array.isArray(sp.error) ? sp.error[0] : sp.error) || "";
  const [t, format, allowance, plans] = await Promise.all([
    getTranslations("Settings.Delete"),
    getFormatter({ locale }),
    allowanceRead,
    plansRead,
  ]);
  /* تحذير الاشتراك المدفوع لمن باقته الحالية بسعر أكبر من صفر وحدهم. */
  const paid = allowance.ok ? currentPaidPlan(allowance.data.plan.id, plans.ok ? plans.plans : null) : null;
  const activeUntil = paid && allowance.ok ? formatRenewalDate(format, new Date(allowance.data.period.end)) : null;

  return (
    <SettingsShell
      active="data"
      title={t("title")}
      lede={t("lede")}
    >
      <div className="flex flex-col gap-4">
        <SettingsCard title={t("deletedTitle")}>
          <ul className="mt-3 flex list-disc flex-col gap-2 ps-5 leading-base text-ink-2">
            {DELETED.map((d) => (
              <li key={d}>{t(d)}</li>
            ))}
          </ul>
        </SettingsCard>

        <SettingsCard title={t("keptTitle")}>
          <ul className="mt-3 flex list-disc flex-col gap-2 ps-5 leading-base text-ink-2">
            {KEPT.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </SettingsCard>

        <SettingsCard title={t("whenTitle")}>
          <p className="mt-2 max-w-measure leading-base text-ink-2">
            {t("whenBody")}
          </p>
        </SettingsCard>

        <DeleteForm googleError={googleError} activeUntil={activeUntil} />
      </div>
    </SettingsShell>
  );
}
