import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/* Follows the «تم إيقاف حسابك» ("Your account has been suspended") message: the message itself is plain text in
   `Auth.Errors` so it works wherever an auth error is shown, and the link here goes to the existing contact page
   (WhatsApp first, then the form). */
export function BannedSupportLink() {
  const t = useTranslations("Auth.Banned");
  return (
    <Link
      href="/contact"
      className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
    >
      {t("contact")}
    </Link>
  );
}
