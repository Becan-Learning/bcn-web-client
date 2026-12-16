"use client";

import { useEffect, useRef } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { ShrinkIcon } from "@/components/becan/icons";
import { zoomKeyTarget, type ExplainTarget } from "@/lib/session/slides";
import { focusAskOrPause } from "./focus-fallback";
import { LargeSlide } from "./large-slide";
import { ExplainButton } from "./slide-thumb";

/** The slide large over the whole screen (a Radix dialog: focus trap, Escape and the portal), on `wide` and on a portrait tablet; a phone opens it in a sheet (`slides-sheet.tsx`). The arrows follow
    the UI language (`zoomKeyTarget`). `page` is null when it is closed. */
export function SlidesZoom({
  page,
  numPages,
  ratio,
  target,
  covered,
  onGo,
  onClose,
  onExplain,
}: {
  page: number | null;
  numPages: number;
  ratio: number;
  /** "اشرح السلايد" (Explain the slide) for the page, or null for no button */
  target: ExplainTarget | null;
  /** The slides have no place on the screen any more (the full-screen board, the chat over them): the card that focus would return to is not there to take it */
  covered: boolean;
  /** Go to a page (the feed clamps it to the file) */
  onGo: (page: number) => void;
  onClose: () => void;
  /** "اشرح السلايد" (Explain the slide): closes the large view and then jumps */
  onExplain: (target: ExplainTarget) => void;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const gone = useRef(covered);
  useEffect(() => {
    gone.current = covered;
    return () => {
      gone.current = true;
    };
  }, [covered]);

  return (
    <Dialog.Root
      open={page !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <div data-theme="dark" data-surface="session" className="text-ink">
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              if (!gone.current) return;
              event.preventDefault();
              focusAskOrPause();
            }}
            onKeyDown={(event) => {
              if (page === null) return;
              const to = zoomKeyTarget(event.key, locale, page, numPages);
              if (to === null) return;
              event.preventDefault();
              onGo(to);
            }}
            className="fixed inset-0 z-50 flex flex-col bg-ground/90 p-4 backdrop-blur-sm"
          >
            {/* There is one visible counter, below the slide near the thumb; the title is for the screen reader */}
            <div className="mx-auto flex w-full max-w-5xl shrink-0 items-center justify-end gap-3 pb-2">
              {target ? (
                <span className="me-auto flex h-11 items-center">
                  <ExplainButton target={target} onClick={() => onExplain(target)} />
                </span>
              ) : null}
              <Dialog.Title className="sr-only">
                {t("Slides.slideOf", { number: number(page ?? 1), total: number(numPages) })}
              </Dialog.Title>
              <Dialog.Close
                aria-label={t("Slides.closeZoom")}
                className="flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-surface hover:text-ink"
              >
                <ShrinkIcon className="h-4 w-4" />
              </Dialog.Close>
            </div>
            {page !== null ? (
              <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col">
                <LargeSlide page={page} numPages={numPages} ratio={ratio} onGo={onGo} />
              </div>
            ) : null}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
