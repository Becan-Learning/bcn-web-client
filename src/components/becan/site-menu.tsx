"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { Link } from "@/i18n/navigation";
import { directionOf } from "@/i18n/direction";
import { CloseIcon, MenuIcon } from "./icons";
import { LanguageSwitcher } from "./language-switcher";

/* The header menu on mobile (below `md`).

   At 320–390px the header has room for three things, not five: the logo, the
   account link (Sign in / Your courses — the action a visitor always needs),
   and the menu button. So the section links and the language switcher live here instead of
   five items crowding one line, overlapping or breaking onto a second line.

   Radix Dialog is used for the mechanism alone: focus trap · Escape · portal · returning
   focus to the button on close. The look comes from tokens. The panel slides in from the
   end edge (right in LTR, left in RTL — logical, not the
   physical direction), and its motion is CSS that `prefers-reduced-motion` zeroes globally.

   Clicking a link closes it: `Dialog.Close asChild` wraps the link, otherwise
   the panel would stay open over the new page or over the intended section. */
export function SiteMenu({
  nav,
}: {
  nav?: readonly { href: string; label: string }[];
}) {
  const t = useTranslations("SiteHeader");
  const locale = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={t("menu")}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-pill border border-line text-ink transition-colors hover:bg-surface-2 md:hidden"
        >
          <MenuIcon />
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="bcn-menu-overlay fixed inset-0 z-40 bg-ground/80" />
        <Dialog.Content
          dir={directionOf(locale)}
          data-theme="light"
          aria-describedby={undefined}
          className="bcn-menu-panel fixed inset-y-0 end-0 z-50 flex w-[min(20rem,calc(100%_-_3rem))] flex-col gap-2 overflow-y-auto border-s border-line bg-ground p-4 shadow-lift"
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="ps-2 font-display text-xl font-bold text-ink">
              {t("menu")}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t("closeMenu")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill border border-line text-ink transition-colors hover:bg-surface-2"
              >
                <CloseIcon />
              </button>
            </Dialog.Close>
          </div>

          {nav?.length ? (
            <nav className="mt-2 flex flex-col border-t border-line pt-2">
              {nav.map((l) => (
                <Dialog.Close asChild key={l.href}>
                  <Link
                    href={l.href}
                    className="inline-flex min-h-11 items-center rounded-md px-2 text-lg font-semibold text-ink hover:bg-surface-2"
                  >
                    {l.label}
                  </Link>
                </Dialog.Close>
              ))}
            </nav>
          ) : null}

          <div className="mt-2 flex border-t border-line pt-4">
            <LanguageSwitcher />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
