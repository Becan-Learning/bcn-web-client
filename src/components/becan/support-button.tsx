import { useTranslations } from "next-intl";
import { WhatsappIcon } from "@/components/becan/icons";
import { whatsappHref } from "@/lib/data/support";

/* The floating support button — WhatsApp, on every page.

   **An aubergine disc, not amber**: amber is for the pressable element, and this
   is one — but it is resident on every screen, and the rule «one amber button per screen»
   would have broken on every page at once, and it would compete with the screen's primary action. So it takes
   the stage color: present without competing.

   **Not green either**: `--live` means «happening now», and WhatsApp green is a brand
   color that is not in this palette — and `tokens.css` forbids any explicit color value.
   The icon alone is enough to recognize it.

   **It lives in `PageShell`** — that is, in all the light screens but not the session:
   the session screen has all its controls in the bottom third on mobile (Pattern 10), and a
   floating disc there would land on the toolbar itself.

   **At the end of the line** (left in RTL) so it does not sit under the thumb where the
   reader starts, and at size 56 it clears the 44px minimum.

   **The session rating card** (`session-rating.tsx`) rises above the disc by its size
   (56px + a 16px gap) so it does not cover its corner: if the disc's position or size changes,
   change the card's offset with it.

   `print:hidden` so it does not print with the invoice. */

export function SupportButton() {
  const t = useTranslations("SupportButton");
  return (
    <a
      href={whatsappHref(t("context"))}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("ariaLabel")}
      className="group fixed end-4 bottom-4 z-40 flex h-14 w-14 items-center justify-center rounded-pill bg-aubergine-deep text-on-dominant shadow-lift transition-transform duration-200 hover:-translate-y-1 md:end-6 md:bottom-6 print:hidden"
    >
      <WhatsappIcon className="h-7 w-7" />

      {/* The label appears on hover on desktop only: there is no hover on
          mobile, and showing it always would turn the disc into a bar that competes with the content. */}
      <span className="pointer-events-none absolute end-full me-3 hidden whitespace-nowrap rounded-md bg-ink px-3 py-1.5 text-sm font-semibold text-ground opacity-0 transition-opacity duration-200 group-hover:opacity-100 md:block">
        {t("help")}
      </span>
    </a>
  );
}
