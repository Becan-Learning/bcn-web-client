import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { ArrowBack } from "@/components/becan/icons";
import { Section } from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { SignOut } from "./sign-out";

/* The unified settings layout — the subscription and invoices share its shell.

   The student does not separate "Settings" from "Subscription": both are "my account". Splitting them into
   two shells would mean two similar navigation lists in the same product.

   **A list of sections on mobile, and two columns on desktop**, as the brief asks:
   `/settings` is the list, and each section is its own page. On desktop the list lives
   in a sticky side column, and on mobile a single back link returns to it. */

export type SectionId =
  "account" | "subscription" | "invoices" | "data";

export const SETTINGS_SECTIONS: {
  id: SectionId;
  href: string;
}[] = [
  {
    id: "account",
    href: "/settings/account",
  },
  {
    id: "subscription",
    href: "/settings/subscription",
  },
  {
    id: "invoices",
    href: "/settings/invoices",
  },
  {
    id: "data",
    href: "/settings/data",
  },
];

export async function SettingsShell({
  active,
  title,
  lede,
  children,
}: {
  active: SectionId;
  title: string;
  lede?: string;
  children: React.ReactNode;
}) {
  const t = await getTranslations("Settings");
  return (
    <PageShell>
      <SiteHeader />

      <Section className="pt-8 pb-16 md:pt-12">
        {/* Back on mobile where there is no side column — the arrow is flipped so it points to the start */}
        <Link
          href="/settings"
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-ink-2 md:hidden"
        >
          <ArrowBack className="h-4 w-4" />
          {t("title")}
        </Link>

        <div className="md:grid md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
          <nav aria-label={t("sections")} className="hidden md:block">
            <p className="font-display text-2xl font-bold text-ink">
              {t("title")}
            </p>

            <ul className="mt-4 flex flex-col gap-1">
              {SETTINGS_SECTIONS.map((s) => {
                const on = s.id === active;
                /* The class is built conditionally rather than stacking two classes of equal priority */
                return (
                  <li key={s.id}>
                    <Link
                      href={s.href}
                      aria-current={on ? "page" : undefined}
                      className={`flex min-h-11 items-center rounded-md px-3 font-semibold ${
                        on ? "bg-tint-aubergine text-ink" : "text-ink-2"
                      }`}
                    >
                      {t(s.id)}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <SignOut />
          </nav>

          <div className="mt-6 md:mt-0">
            <h1 className="font-display text-3xl leading-tight font-bold text-ink md:text-4xl">
              {title}
            </h1>
            {lede ? (
              <p className="mt-3 max-w-measure leading-base text-ink-2">
                {lede}
              </p>
            ) : null}

            <div className="mt-8">{children}</div>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}

/** A card inside a section — a light border and a white surface, with no heavy shadows. */
export function SettingsCard({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-line bg-surface p-5 md:p-6 ${className}`}
    >
      {title ? (
        <h2 className="text-lg font-bold text-ink md:text-xl">{title}</h2>
      ) : null}
      {children}
    </section>
  );
}
