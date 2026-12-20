import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Notice, noticeActionClass } from "./notice";

/* The backend quotes an Upgrade (All courses for a student on a one-Course Plan) but this page sells purchases only: it says so plainly and charges nothing. The Upgrade is its own ticket (web 156). */
export function UpgradeNotice() {
  const t = useTranslations("Checkout");
  return (
    <Notice title={t("upgradeSoon.title")}>
      <p>{t("upgradeSoon.body")}</p>
      <Link href="/home" className={noticeActionClass}>{t("upgradeSoon.open")}</Link>
    </Notice>
  );
}
