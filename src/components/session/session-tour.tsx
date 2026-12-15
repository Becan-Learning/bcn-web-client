"use client";

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Popover } from "radix-ui";
import { CloseIcon } from "@/components/becan/icons";
import { hasSeenTour, markTourSeen } from "@/lib/session/tour";
import { directionOf } from "@/i18n/direction";

/* First-lesson tour: three steps (Ask · tapping the stage · Pause), each pointing at its element on the screen, shown once per account.

   The moment: when the control bar first appears (`ready`), that is, after the greeting has started and the first shot is ready, and it
   sits still waiting for the student with no time limit, so it does not compete with the "ابدأ" (Start) button. The tour blocks nothing
   (an unconditioned Radix Popover: no focus trap and no layer over the page) and does not touch the audio or the tutor: it does not press
   or focus the "اسأل" (Ask) box (focus is an intent that opens a discussion, ADR 0003), and it does not require pressing "وقّف" (Pause).
   It counts as "seen" the moment it appears, so someone who closes it or leaves midway never gets it again.

   The anchors are `data-tour` attributes inside the screen root (`ask` · `stage` · `pause`). The pause button is only drawn when there is
   audio to pause; if it is absent, the tour points at the control bar (`controls`). The position is computed every frame from the live
   element, so it follows the bar when it changes after "ابدأ" (Start). */

const STEPS = ["ask", "stage", "pause"] as const;
type TourStep = (typeof STEPS)[number];

const PLACEMENT: Record<TourStep, { side: "top" | "bottom"; offset: number }> = {
  ask: { side: "top", offset: 10 },
  stage: { side: "bottom", offset: 8 },
  pause: { side: "top", offset: 10 },
};

export function SessionTour({
  accountId,
  ready,
  root,
}: {
  accountId: string;
  /** The bar is visible, with no error and no ending: what the tour points at exists */
  ready: boolean;
  /** The screen root in which the anchors are searched for */
  root: RefObject<HTMLElement | null>;
}) {
  const [seen] = useState(() => hasSeenTour(accountId));
  const [closed, setClosed] = useState(false);
  const open = ready && !seen && !closed;

  useEffect(() => {
    if (open) markTourSeen(accountId);
  }, [open, accountId]);

  if (!open) return null;
  return <Tour root={root} onClose={() => setClosed(true)} />;
}

function Tour({ root, onClose }: { root: RefObject<HTMLElement | null>; onClose: () => void }) {
  const t = useTranslations("Session.tour");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const titleId = useId();
  const bodyId = useId();
  const next = useRef<HTMLButtonElement>(null);
  const before = useRef<Element | null>(null);

  /* Default anchor that reads the live element on every measurement (the button may appear or disappear and the stage moves with the screen) */
  const anchor = useMemo(() => ({
    current: {
      getBoundingClientRect: () => {
        const scope = root.current;
        const element =
          scope?.querySelector<HTMLElement>(`[data-tour="${step}"]`) ??
          (step === "pause" ? scope?.querySelector<HTMLElement>('[data-tour="controls"]') : null) ??
          scope;
        if (!element) return new DOMRect();
        const rect = element.getBoundingClientRect();
        /* The stage is large: the card sits below its middle (inside it), not below its edge, so it does not hang over the bar */
        return step === "stage" ? new DOMRect(rect.x, rect.y + rect.height / 2, rect.width, 0) : rect;
      },
    },
  }), [root, step]);

  const { side, offset } = PLACEMENT[step];

  return (
    <Popover.Root open modal={false} onOpenChange={(value) => { if (!value) onClose(); }}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          data-theme="dark"
          data-surface="session"
          dir={directionOf(locale)}
          side={side}
          sideOffset={offset}
          align="center"
          collisionPadding={12}
          updatePositionStrategy="always"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          /* Pressing outside does not close it: the student presses "ابدأ" (Start) or the stage while the tour is open */
          onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            before.current = document.activeElement;
            next.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            /* Focus returns to a button that had it, never to a field (focusing the "اسأل" (Ask) box is an intent that calls the tutor) */
            const previous = before.current;
            if (previous instanceof HTMLButtonElement && previous.isConnected) previous.focus();
          }}
          className="bcn-tour z-50 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-line bg-surface-3 p-4 text-ink shadow-lift"
        >
          <div className="flex items-start justify-between gap-2">
            <div aria-live="polite" aria-atomic="true" className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold leading-snug text-ink">{t(`${step}.title`)}</h2>
              <p id={bodyId} className="mt-1 text-sm leading-base text-ink-2">{t(`${step}.body`)}</p>
            </div>
            <Popover.Close asChild>
              <button
                type="button"
                aria-label={t("close")}
                className="-mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:text-ink"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </Popover.Close>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-sm text-ink-2">{t("progress", { number: number(index + 1), total: number(STEPS.length) })}</p>
            {/* Inverted, not amber: the only amber on the screen is the start button (as in the screen-flip notice) */}
            <button
              ref={next}
              type="button"
              onClick={() => (last ? onClose() : setIndex(index + 1))}
              className="inline-flex h-11 items-center justify-center rounded-pill bg-ink px-6 text-sm font-bold text-ground"
            >
              {last ? t("done") : t("next")}
            </button>
          </div>
          <Popover.Arrow className="fill-surface-3" width={16} height={8} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
