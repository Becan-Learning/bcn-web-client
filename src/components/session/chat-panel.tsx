"use client";

import { useEffect, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { CloseIcon } from "@/components/becan/icons";
import type { ChatModel } from "./session-screen";
import { SheetGrab } from "./sheet-grab";
import { useSheetDrag } from "./use-sheet-drag";
import type { Arrangement } from "./use-session-layout";

/* The chat panel («اسأل المدرّس», "Ask the tutor"): its header (the title, the remaining live answers, and the close button), the conversation, and at
   the bottom «كمّل» (Continue) when the discussion shows it (then the only amber button) and the input box. It takes focus when it opens while the input box
   is disabled (`panel`), and closes on Escape. Its shape comes from the arrangement: the sheet (`compact`) is a different tree (the drag handle and the
   slide-up motion), so it is chosen in JS; the others are classes driven by arrangement variants:

   - `wide`: a panel in the side column above the slides; it folds to its header when the student asks for the slides above it (`collapsed`).
   - `compact`: a sheet from the bottom that stands under the board, covering what is below it while the drawn live answer stays visible; it is dragged
     down from its header to close, and it stays above the keyboard. The «اسأل» (Ask) status sits at its bottom because it covers the bar.
   - `board`: a column beside the board, full screen (or under it vertically), in place of its buttons; the «اسأل» status sits at its bottom as well. */

export function ChatPanel({
  chat,
  arrangement,
  panel,
  status,
  className,
}: {
  chat: ChatModel;
  arrangement: Arrangement;
  panel: RefObject<HTMLElement | null>;
  /** The «اسأل» (Ask) status, for when it is not announced anywhere other than the panel. */
  status: ReactNode;
  /** Its position in the screen grid. */
  className: string;
}) {
  const t = useTranslations("Session");
  const sheet = arrangement === "compact";
  const drag = useSheetDrag(chat.close);
  useKeyboardInset(panel, sheet);
  const collapsed = arrangement === "wide" && chat.collapsed;

  const heading = (
    <>
      <div className="flex min-w-0 flex-1 flex-col leading-snug">
        <h2 className="text-base font-semibold text-ink">{t("ask.form")}</h2>
        {chat.leftText ? <p className="text-sm text-ink-2">{chat.leftText}</p> : null}
      </div>
      {/* The slides above the folded conversation: a button that brings them back */}
      {collapsed ? (
        <button
          type="button"
          onClick={chat.expand}
          className="inline-flex h-11 shrink-0 items-center rounded-pill border border-line px-3.5 text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          {t("showChat")}
        </button>
      ) : null}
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
      className={`flex min-h-0 flex-col focus-visible:outline-offset-[-2px] ${className} ${
        sheet
          ? "bcn-sheet relative z-20 h-[max(calc(100%-var(--keyboard,0px)),14rem)] mb-[var(--keyboard,0px)] self-end rounded-t-[1.5rem] bg-surface-3 shadow-lift"
          : `overflow-hidden rounded-lg animate-board-in wide:border wide:border-line wide:bg-panel board:bg-surface-3 ${collapsed ? "wide:shrink-0" : "wide:flex-1"}`
      }`}
    >
      {sheet ? (
        <SheetGrab drag={drag}>{heading}</SheetGrab>
      ) : (
        <div className={`flex shrink-0 items-center wide:gap-3 wide:py-3 wide:pe-2.5 wide:ps-5 board:gap-2 board:py-1.5 board:pe-1.5 board:ps-4 ${collapsed ? "" : "border-b border-line"}`}>
          {heading}
        </div>
      )}
      {collapsed ? null : (
        <>
          {chat.transcript("flex-1 compact:min-h-16 compact:border-t compact:border-line compact:px-4 compact:py-3.5 wide:min-h-16 wide:px-5 wide:py-4 board:min-h-12 board:px-4 board:py-3")}
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-line compact:px-4 compact:pt-2.5 compact:pb-[max(1rem,env(safe-area-inset-bottom))] wide:px-5 wide:pb-4 wide:pt-3.5 board:px-3 board:pb-3 board:pt-2.5">
            {status ? <div className="contents text-center text-[0.8125rem] leading-snug text-ink-2">{status}</div> : null}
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
          </div>
        </>
      )}
    </motion.section>
  );
}

/* The mobile keyboard covers the bottom of the page without shrinking it (the browser shrinks only the visual viewport): its height is a CSS variable on the sheet
   (`--keyboard`), so the sheet rises above it and the input box stays visible. It is written on the element directly, so the screen is not redrawn on every change. */
function useKeyboardInset(target: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = target.current;
    if (!enabled || !viewport || !element) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      element.style.setProperty("--keyboard", `${Math.round(inset)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      element.style.removeProperty("--keyboard");
    };
  }, [target, enabled]);
}
