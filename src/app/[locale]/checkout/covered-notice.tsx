import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Notice, noticeActionClass } from "./notice";

/* The student already has what the page sells (the backend's `ALREADY_COVERED` or `NOTHING_TO_BUY`): said plainly, nothing to pay. Shown by the page when the quote is refused and by the form when starting is. */
export function CoveredNotice() {
  const t = useTranslations("Checkout");
  return (
    <Notice title={t("covered.title")} actions={<Link href="/home" className={noticeActionClass}>{t("covered.open")}</Link>}>
      <p>{t("covered.body")}</p>
    </Notice>
  );
}
