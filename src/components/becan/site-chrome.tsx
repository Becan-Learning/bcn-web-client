import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { BecanLogo } from "./logo";
import { OfflineBar } from "./offline-bar";
import { SupportButton } from "./support-button";
import { LanguageSwitcher } from "./language-switcher";
import { SiteAccountLink } from "./site-account-link";
import { SiteMenu } from "./site-menu";

/* The offline bar lives here, not in the root layout: `PageShell` is the shell
   of the light screens only, and the session does not use it — it has its own offline
   state inside it, so two bars never meet on one screen. */
const FOOTER_LINKS = [
  { href: "/#how", label: "how" },
  { href: "/plans", label: "pricing" },
  { href: "/faq", label: "faq" },
  { href: "/contact", label: "contact" },
  { href: "/status", label: "status" },
  { href: "/join", label: "login" },
] as const;

const LEGAL_LINKS = [
  { href: "/terms", label: "terms" },
  { href: "/privacy", label: "privacy" },
  { href: "/refunds", label: "refunds" },
  { href: "/cookies", label: "cookies" },
] as const;

/* The footer is always at the bottom of the screen even when the content is short: the shell is a
   flex column with a minimum height equal to the screen height (`dvh`, so it follows the browser bar on mobile),
   and the footer's `mt-auto` takes all the surplus space above it. This is used instead of `flex-1` on
   every page because pages do not agree on a single content element to stretch, and `mt-auto`
   works on any of them without the page knowing. */
export function PageShell({
  children,
  withFooter = false,
}: {
  children: React.ReactNode;
  withFooter?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <OfflineBar />
      {children}
      {withFooter ? <SiteFooter /> : null}
      <SupportButton />
    </div>
  );
}

function SiteFooter() {
  const t = useTranslations("SiteFooter");
  return (
    <footer data-theme="dark" className="mt-auto bg-aubergine-deep">
      <div className="mx-auto w-full max-w-page px-4 py-12 md:px-8 xl:px-10">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <BecanLogo height={56} onDark className="h-14 w-auto self-start" />

          <div className="grid gap-8 sm:grid-cols-2 md:min-w-[34rem] md:grid-cols-[1fr_auto]">
            <address className="not-italic text-sm leading-base text-ink-2">
              <p className="font-semibold text-ink">{t("contactInfo")}</p>
              <dl className="mt-3 flex flex-col gap-2">
                <div>
                  <dt className="inline">{t("emailLabel")}</dt>
                  <dd className="inline" dir="ltr">
                    <a
                      href="mailto:support@chapter14.net"
                      className="underline underline-offset-4"
                    >
                      {t("email")}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="inline">{t("phoneLabel")}</dt>
                  <dd className="inline" dir="ltr">
                    <a
                      href="tel:+966508337658"
                      className="underline underline-offset-4"
                    >
                      {t("phone")}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="inline">{t("addressLabel")}</dt>
                  <dd className="inline">
                    {t("address")}
                  </dd>
                </div>
                <div>
                  <dt className="inline">{t("businessLabel")}</dt>
                  <dd className="inline" dir="ltr">
                    {t("businessNumber")}
                  </dd>
                </div>
              </dl>
            </address>

            <nav
              aria-label={t("siteLinks")}
              className="flex flex-wrap content-start gap-x-2 gap-y-1"
            >
              {FOOTER_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex min-h-11 items-center px-2 text-ink-2"
                >
                  {t(link.label)}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        <nav
          aria-label={t("policies")}
          className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-4"
        >
          {LEGAL_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center px-2 text-sm text-ink-2"
            >
              {t(link.label)}
            </Link>
          ))}
          <LanguageSwitcher />
        </nav>
      </div>
    </footer>
  );
}

/** minimal: no «دخول» ("Sign in") link — it makes no sense inside the sign-in screen itself.
    nav: links to the page sections — for the landing page only.
    loginAsButton: an outlined «دخول» button as the landing brief requires.
      The other screens keep it as a text link, as approved. */
export function SiteHeader({
  minimal = false,
  nav,
  loginAsButton = false,
}: {
  minimal?: boolean;
  nav?: readonly { href: string; label: string }[];
  loginAsButton?: boolean;
}) {
  return (
    <header className="border-b border-line">
      {/* The vertical padding was reduced when the logo was enlarged: the logo is a two-line composition
          (wordmark and tagline) so it needs height to be readable, and 20px of padding above it
          was pushing the bar to 104px. */}
      <div className="mx-auto flex w-full max-w-page items-center justify-between gap-2 px-4 py-3 md:gap-3 md:px-8 md:py-4 xl:px-10">
        {/* The logo as it is in the identity file. Slightly smaller on mobile so
            there is room left for the navigation, and the ratio is the same at both sizes.
            `priority` because it is always at the top of the first page. */}
        <Link href="/" className="inline-flex min-h-11 min-w-11 items-center">
          <BecanLogo height={64} priority className="h-13 w-auto md:h-16" />
        </Link>

        {/* Mobile: account + menu button only. From `md` up everything is
            on one line as before. The links and the language switcher used to be visible on
            mobile too (five items in 390px), so they overlapped at 320px and wrapped onto
            a second line for long account labels («Your courses»); that is why
            they moved into the `SiteMenu` panel instead of being clipped or shrunk below
            44px. The account link stays visible because it is the action a
            visitor needs on every page. */}
        <div className="flex shrink-0 items-center justify-end gap-1">
          {nav?.length ? (
            <nav className="hidden items-center md:flex">
              {nav.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="inline-flex min-h-11 items-center px-3 font-semibold text-ink-2"
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          ) : null}

          {minimal ? null : <SiteAccountLink asButton={loginAsButton} />}

          <div className="hidden md:flex">
            <LanguageSwitcher />
          </div>
          <SiteMenu nav={nav} />
        </div>
      </div>
    </header>
  );
}
