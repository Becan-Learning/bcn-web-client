"use client";

import { useTranslations } from "next-intl";
import { QuietLink, Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";

/* E1 — 404.

   Three parts, as the rule for every error screen: **what happened · why ·
   what to do now**. The third is an acceptance condition — a screen with no
   possible action is rejected.

   No illustrations and no jokes: the student got here while looking for
   something, and a joke delays them from it. And no amber button: three
   equal exits rather than one favored action — we do not know which one
   they meant. */

const WAYS = [
  { href: "/home", label: "courses" },
  { href: "/courses", label: "search" },
  { href: "/", label: "home" },
] as const;

export function NotFoundContent() {
  const t = useTranslations("NotFound");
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
          <nav aria-label={t("waysLabel")} className="mt-8 flex flex-col items-start">
            {WAYS.map((w) => (
              <QuietLink key={w.href} href={w.href}>
                {t(w.label)}
              </QuietLink>
            ))}
          </nav>
        </div>
      </Section>
    </PageShell>
  );
}
