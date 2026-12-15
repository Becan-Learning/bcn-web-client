"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { GhostButton, QuietLink } from "@/components/becan/kit";
import { SettingsCard } from "../_shell";

/* S4 — download your data.

   The export does not happen immediately: it is prepared and then its link is delivered — and honesty about that is better
   than a loading spinner that lies. For this reason the button says what will happen, and the state after it says
   where to find it. */

export function DataView() {
  const t = useTranslations("Settings.Data");
  const [asked, setAsked] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <SettingsCard title={t("downloadTitle")}>
        <p className="mt-2 max-w-measure leading-base text-ink-2">
          {t("downloadBody")}
        </p>

        {asked ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 rounded-md bg-tint-amber p-4 leading-base text-ink"
          >
            {t("requested")}
          </p>
        ) : (
          <GhostButton
            onClick={() => setAsked(true)}
            className="mt-5 w-full sm:w-fit"
          >
            {t("download")}
          </GhostButton>
        )}
      </SettingsCard>

      <SettingsCard title={t("deleteTitle")}>
        <p className="mt-2 max-w-measure leading-base text-ink-2">
          {t("deleteBody")}
        </p>

        <div className="mt-4">
          <QuietLink href="/settings/delete">{t("deleteLink")}</QuietLink>
        </div>
      </SettingsCard>
    </div>
  );
}
