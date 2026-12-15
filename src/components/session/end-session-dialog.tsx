"use client";

import { useLocale, useTranslations } from "next-intl";
import { AlertDialog } from "radix-ui";
import { directionOf } from "@/i18n/direction";

/* «أنهِ الحصة؟» (End the session?) (W7): the tutor heard or read a request to end (`end_session` from the front door) and the core does not end by itself, so we ask the student
   on screen before anything else. Yes: the same path as the student leaving with their button (a last heartbeat, then `end` with reason `student`), and the tutor's room is closed; no (or Escape):
   nothing happens, and the session goes on as it was (we neither stop the audio nor change the screen behind it).

   Radix `AlertDialog` for the mechanics only (focus trap · Escape · the portal · focus on «كمّل» (Continue) first, so an accidental press does not end the session).
   On mobile it is a sheet from the bottom (the bottom third, pattern 10), and on wider screens a box in the middle of the screen. It is inside the portal, so it restores the dark session surface itself. */

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill bg-pressable px-6 font-semibold text-on-pressable";
const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2";

export function EndSessionDialog({
  open,
  onCancel,
  onCloseAutoFocus,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  /** Who gets focus back on close (no button opens the dialog, so the decision belongs to whoever opened it) */
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("Session.endSession");
  const locale = useLocale();
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay data-theme="dark" data-surface="session" className="bcn-menu-overlay fixed inset-0 z-40 bg-ground/80" />
        <AlertDialog.Content
          dir={directionOf(locale)}
          data-theme="dark"
          data-surface="session"
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 rounded-t-xl border-t border-line bg-surface-3 p-5 text-ink shadow-lift md:inset-0 md:m-auto md:h-fit md:w-[26rem] md:rounded-xl md:border"
        >
          <AlertDialog.Title className="text-xl font-bold text-ink">{t("title")}</AlertDialog.Title>
          <AlertDialog.Description className="leading-base text-ink-2">{t("hint")}</AlertDialog.Description>
          <div className="flex flex-wrap items-center gap-3">
            <AlertDialog.Action asChild>
              <button type="button" onClick={onConfirm} className={PRIMARY}>{t("confirm")}</button>
            </AlertDialog.Action>
            <AlertDialog.Cancel asChild>
              <button type="button" className={SECONDARY}>{t("cancel")}</button>
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
