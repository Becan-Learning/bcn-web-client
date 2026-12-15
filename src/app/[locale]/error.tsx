"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PrimaryButton, QuietLink, Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { useRetry } from "@/components/becan/use-retry";

/* E2 — a general error.

   Three parts: **what happened · why · what to do now**.

   **A raw error code with no explanation is forbidden**: the `digest` is
   shown because it saves support half of the conversation, but it is
   preceded by a line that says what it is and who it is for — so the
   student does not read it as an incantation. And if no digest arrives,
   neither a blank nor «غير معروف» ("unknown") is shown in its place.

   No `<html>` or `<body>`: this is an error inside the layout, not
   `global-error`.

   **Retrying re-reads the server**: see `useRetry`. */

export default function ErrorScreen({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Error");
  const retry = useRetry(reset);
  return (
    <PageShell>
      <SiteHeader />

      <Section className="pt-12 pb-16 md:pt-16">
        <div className="max-w-measure">
          {/* What happened */}
          <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
            {t("title")}
          </h1>

          {/* Why */}
          <p className="mt-4 leading-base text-ink-2">
            {t("body")}
          </p>

          {/* What to do now */}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <PrimaryButton onClick={retry} className="w-full sm:w-fit">
              {t("retry")}
            </PrimaryButton>

            <QuietLink href="/home">{t("courses")}</QuietLink>
          </div>

          <p className="mt-8 text-sm text-ink-2">
            {t.rich("help", {
              contact: (chunks) => (
                <Link
                  href="/contact"
                  className="font-semibold text-pressable underline underline-offset-4"
                >
                  {chunks}
                </Link>
              ),
              status: (chunks) => (
                <Link
                  href="/status"
                  className="font-semibold text-pressable underline underline-offset-4"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>

          {/* The code comes after its explanation, not before — and for whom it helps */}
          {error.digest ? (
            <p className="mt-4 text-sm text-ink-2">
              {t.rich("digest", {
                digest: error.digest,
                code: (chunks) => (
                  <span dir="ltr" className="font-semibold text-ink">{chunks}</span>
                ),
              })}
            </p>
          ) : null}
        </div>
      </Section>
    </PageShell>
  );
}
