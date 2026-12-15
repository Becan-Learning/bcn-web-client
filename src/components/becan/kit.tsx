import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ArrowForward, Chevron } from "./icons";
import { BecanLogo } from "./logo";
import { OfflineBar } from "./offline-bar";
import { SupportButton } from "./support-button";
import { LanguageSwitcher } from "./language-switcher";
import { SiteAccountLink } from "./site-account-link";
import { SiteMenu } from "./site-menu";

/* The approved design elements. Every new screen is built from them rather than reinventing them. */

/** Position of the highlight around the word — shared by the static and the drawn versions.

    The side overshoot is narrower on mobile: 28px is enough on wide screens,
    but a word that starts at the container's edge at 390px pushes the highlight off
    the screen — and overflow to the left in RTL does not show up in scrollWidth. */
export const highlightBox =
  "absolute -inset-x-3 sm:-inset-x-7 -top-[0.04em] -bottom-[0.08em] z-0 block -rotate-3";

/** An amber brush highlight behind a word in the headline. Once per screen. */
export function HighlightSvg() {
  return (
    <svg
      viewBox="0 0 240 74"
      preserveAspectRatio="none"
      className="h-full w-full text-highlight"
    >
      <defs>
        {/* Noise that displaces the edges so they fray like brush bristle marks */}
        <filter
          id="bcn-brush"
          x="-16%"
          y="-45%"
          width="132%"
          height="190%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.014 0.16"
            numOctaves="4"
            seed="9"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        {/* A mask that carves dry horizontal streaks into the highlight */}
        <mask id="bcn-brush-mask">
          <rect x="-12" y="-12" width="264" height="98" fill="white" />
          <g stroke="black" strokeLinecap="round" filter="url(#bcn-brush)">
            <path d="M2 22h236" strokeWidth="2.6" opacity="0.8" />
            <path d="M2 33h236" strokeWidth="1.5" opacity="0.5" />
            <path d="M2 44h236" strokeWidth="2.2" opacity="0.7" />
            <path d="M2 55h236" strokeWidth="1.3" opacity="0.45" />
          </g>
        </mask>
      </defs>
      <rect
        x="6"
        y="10"
        width="228"
        height="54"
        rx="2"
        fill="currentColor"
        filter="url(#bcn-brush)"
        mask="url(#bcn-brush-mask)"
      />
    </svg>
  );
}

function Highlight() {
  return (
    <span aria-hidden="true" className={highlightBox}>
      <HighlightSvg />
    </span>
  );
}

/** The highlighted word inside the headline — it guarantees the letters are drawn above the highlight. */
export function Marked({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative isolate inline-block">
      <Highlight />
      <span className="relative z-10">{children}</span>
    </span>
  );
}

/* ————— The scribble —————
   A hand-drawn line under a single word, in walnut with a stroke width of 4 — the thickness is a requirement:
   walnut's contrast is 3.07:1, so it must not be used thin. At most once per screen,
   and it is distinct from `Marked`: that one is an amber brush highlight behind the word. */

export function Scribble() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 12"
      preserveAspectRatio="none"
      className="absolute inset-x-0 -bottom-[0.12em] h-[0.28em] w-full text-warmth"
    >
      {/* A slight wave, not a ruler line — the trace of a hand, not a tool */}
      <path
        d="M3 8.5c28-4.2 58-5.4 96-3.6 24 1.1 51 2.6 98 .4"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** The word with the scribble under it. */
export function Scribbled({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative inline-block">
      {children}
      <Scribble />
    </span>
  );
}

/* ————— Bidirectional text —————
   A Latin token inside Arabic text gets its order flipped unless it is wrapped in `dir="ltr"`.
   In text written in JSX it is wrapped by hand, but data texts (FAQ answers,
   for example) arrive as strings, not elements — so they are wrapped here.

   In English, the Arabic run is isolated with `dir="rtl" lang="ar"`.
   A Latin run includes consecutive words: «Apple Pay» is one run, not
   two, otherwise the order of its two words would flip. */
const ARABIC_RUN =
  /([\p{Script=Arabic}][\p{Script=Arabic}\u064B-\u065F\u06700-9]*(?:\s+[\p{Script=Arabic}0-9][\p{Script=Arabic}\u064B-\u065F\u06700-9]*)*)/gu;
const LATIN_RUN =
  /([A-Za-z][A-Za-z0-9.&/+'’-]*(?:\s+[A-Za-z][A-Za-z0-9.&/+'’-]*)*)/g;

export function Copy({ children }: { children: string }) {
  const arabic = useLocale() === "ar";
  const parts = children.split(arabic ? LATIN_RUN : ARABIC_RUN);
  return (
    <>
      {parts.map((part, i) =>
        /* The odd-indexed parts are the runs in the language opposite to the interface */
        i % 2 === 1 ? (
          <span
            key={i}
            dir={arabic ? "ltr" : "rtl"}
            lang={arabic ? undefined : "ar"}
          >
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** The rest of the headline words — positioned so they do not fall under the highlight. */
export function Plain({ children }: { children: React.ReactNode }) {
  return <span className="relative z-10">{children}</span>;
}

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

export function Section({
  children,
  className = "",
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={`mx-auto w-full max-w-page px-4 md:px-8 xl:px-10 ${className}`}
    >
      {children}
    </section>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-sm font-semibold text-ink-2">{children}</p>;
}

/** The primary amber button — one per screen. */
export function PrimaryButton({
  href,
  type,
  onClick,
  children,
  className = "",
  disabled = false,
}: {
  href?: string;
  type?: "submit" | "button";
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const cls = `group inline-flex h-14 items-center justify-center gap-3 rounded-pill bg-pressable px-8 text-lg font-semibold text-on-pressable transition-transform duration-200 hover:-translate-y-1 hover:shadow-lift disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none ${className}`;
  return href ? (
    <Link href={href} className={cls}>
      {children}
      <ArrowForward className="h-5 w-5 transition-transform duration-200 rtl:group-hover:-translate-x-1 ltr:group-hover:translate-x-1" />
    </Link>
  ) : (
    <button type={type ?? "button"} onClick={onClick} disabled={disabled} className={cls}>
      {children}
      <ArrowForward className="h-5 w-5 transition-transform duration-200 rtl:group-hover:-translate-x-1 ltr:group-hover:translate-x-1" />
    </button>
  );
}

/** A quiet link with an arrow — the secondary action; it does not compete with the single amber one. */
export function QuietLink({
  href,
  children,
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-11 items-center gap-2 font-semibold text-ink ${className}`}
    >
      {children}
      <ArrowForward className="h-4 w-4 transition-transform duration-200 rtl:group-hover:-translate-x-1 ltr:group-hover:translate-x-1" />
    </Link>
  );
}

/** A secondary outlined button. */
export function GhostButton({
  href,
  type,
  onClick,
  disabled = false,
  children,
  className = "",
}: {
  href?: string;
  type?: "submit" | "button";
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const cls = `inline-flex h-14 items-center justify-center rounded-pill border border-aubergine-mid px-8 text-lg font-semibold text-aubergine-base disabled:cursor-not-allowed disabled:opacity-60 ${className}`;
  return href ? (
    <Link href={href} className={cls}>
      {children}
    </Link>
  ) : (
    <button type={type ?? "button"} onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label htmlFor={htmlFor} className="block">
      <span className="text-sm font-semibold text-ink-2">{children}</span>
      {hint ? (
        <span className="mt-1 block text-xs text-ink-2">{hint}</span>
      ) : null}
    </label>
  );
}

const controlCls =
  "mt-2 h-14 w-full rounded-xl bg-surface px-4 text-ink shadow-soft placeholder:text-ink-2 border";

/* The border color is built conditionally rather than by adding one class on top of another: two border-color
   classes have equal priority, so the winner is decided by Tailwind's order, not the attribute's order. */
const borderCls = (invalid?: boolean) =>
  invalid ? "border-error" : "border-aubergine-deep";

export function TextField({
  invalid,
  className = "",
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  invalid?: boolean;
}) {
  return (
    <input
      dir="auto"
      {...rest}
      aria-invalid={invalid || undefined}
      className={`${controlCls} ${borderCls(invalid)} ${className}`}
    />
  );
}

/** An error message under the field — text, not color alone. */
export function ErrorText({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="mt-2 text-sm font-semibold text-error">
      {children}
    </p>
  );
}

/** A dropdown with a custom chevron inside an aubergine disc. */
export function SelectField({
  children,
  invalid,
  className = "",
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  id: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <select
        {...rest}
        aria-invalid={invalid || undefined}
        className={`${controlCls} ${borderCls(invalid)} appearance-none pe-14 ${className}`}
      >
        {children}
      </select>
      <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center pt-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-pill bg-aubergine-tint text-aubergine-base">
          <Chevron />
        </span>
      </span>
    </div>
  );
}

/** The aubergine capture bar — data-theme flips the tokens to their dark versions. */
export function CaptureBand({
  title,
  body,
  cta,
  href,
}: {
  title: string;
  body: string;
  cta: string;
  href: string;
}) {
  return (
    <section data-theme="dark" className="bg-aubergine-deep">
      <div className="mx-auto flex w-full max-w-page flex-col gap-7 px-4 py-14 md:flex-row md:items-center md:justify-between md:px-8 xl:px-10">
        <div>
          <h2 className="font-display text-3xl leading-snug font-bold text-ink md:text-4xl">
            {title}
          </h2>
          <p className="mt-3 max-w-measure text-ink-2">{body}</p>
        </div>
        <PrimaryButton href={href} className="shrink-0">
          {cta}
        </PrimaryButton>
      </div>
    </section>
  );
}
