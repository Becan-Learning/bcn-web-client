"use client";

import type { RefObject } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { CloseIcon } from "@/components/becan/icons";
import type { ChatModel } from "./session-screen";
import { SheetGrab } from "./sheet-grab";
import { useKeyboardInset } from "./use-keyboard-inset";
import { useSheetDrag } from "./use-sheet-drag";
import { isPortrait, type Arrangement } from "./use-session-layout";

/* The chat panel («اسأل المدرّس», "Ask the tutor"): its header (the title and the close button), the conversation, and at
   the bottom the «اسأل» (Ask) status, «كمّل» (Continue) when the discussion shows it (then the only amber button) and the input box. It takes focus when it opens while the input box
   is disabled (`panel`), and closes on Escape. Where it stands is in `session-layout.css`:

   - `wide`: the slides rail's own cell, so opening it moves nothing; the slides keep their scroll under it.
   - upright (a phone or a tablet): a sheet over everything under the Stage, and never over the Stage, so the drawn live answer stays visible; it is dragged down from its header to close.
   - a phone on its side and the full-screen board: a column beside the Stage in place of the two columns (under it on a board held upright).

   The sheet is a different tree (the drag handle and the slide-up motion), so it is chosen in JS. With the on-screen keyboard up (`useKeyboardInset`) the history (`.session-chat-history`) gives its
   place to the Stage and the message box. */

export function ChatPanel({
  chat,
  arrangement,
  panel,
}: {
  chat: ChatModel;
  arrangement: Arrangement;
  panel: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("Session");
  const sheet = isPortrait(arrangement);
  const wide = arrangement === "wide";
  const drag = useSheetDrag(chat.close);
  useKeyboardInset(panel);

  const heading = (
    <>
      <h2 className="min-w-0 flex-1 text-base font-semibold leading-snug text-ink">{t("ask.form")}</h2>
      <button
        type="button"
        onClick={chat.close}
        aria-label={t("closeChat")}
        title={t("closeChat")}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface"
      >
        <CloseIcon className="h-5 w-5" />
      </button>
    </>
  );
  const pad = sheet ? "px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]" : wide ? "px-4 pb-4 pt-3.5" : "px-3 pb-3 pt-2.5";

  return (
    <motion.section
      ref={panel}
      {...(sheet ? drag.sheet : {})}
      data-state={sheet ? "open" : undefined}
      tabIndex={-1}
      aria-label={t("chat")}
      onKeyDown={(event) => {
        /* Escape inside the panel closes it (unless an element inside consumed it, such as an open menu) */
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          chat.close();
        }
      }}
      className={`session-chat flex min-h-0 min-w-0 flex-col focus-visible:outline-offset-[-2px] ${
        sheet
          ? "bcn-sheet relative z-20 rounded-t-[1.5rem] bg-surface-3 shadow-lift"
          : `overflow-hidden rounded-lg animate-board-in ${wide ? "border border-line bg-panel" : "bg-surface-3"}`
      }`}
    >
      {sheet ? (
        <div className="session-chat-history shrink-0 overflow-hidden">
          <SheetGrab drag={drag}>{heading}</SheetGrab>
        </div>
      ) : (
        <div className={`flex shrink-0 items-center border-b border-line ${wide ? "gap-3 py-1.5 pe-2 ps-4" : "gap-2 py-0.5 pe-1 ps-4"}`}>{heading}</div>
      )}
      {chat.transcript(`session-chat-history min-h-0 flex-1 ${sheet ? "border-t border-line px-4 py-3" : wide ? "px-4 py-4" : "px-4 py-2.5"}`)}
      <div className={`flex shrink-0 flex-col gap-2 border-t border-line ${pad}`}>
        {chat.status}
        {chat.continueHere ? (
          <button
            type="button"
            onClick={chat.onContinue}
            className={`inline-flex min-h-12 items-center justify-center rounded-pill px-6 text-[0.9375rem] font-semibold transition-colors ${
              /* A spoken question is in progress: «أرسل سؤالك» (Send your question) in the recorder is the only amber button, so «كمّل» (Continue) is outlined */
              chat.recording ? "border border-line text-ink hover:bg-surface" : "bg-pressable text-on-pressable hover:bg-pressable/90"
            }`}
          >
            {t("continue")}
          </button>
        ) : null}
        {chat.composer}
        {chat.notice}
      </div>
    </motion.section>
  );
}
