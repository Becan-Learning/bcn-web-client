"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang } from "@becan/player";
import { Chevron, ClockIcon, GlobeIcon, WhatsappIcon } from "@/components/becan/icons";
import { whatsappHref } from "@/lib/data/support";
import type { Phase } from "@/lib/session/screen-snapshot";
import { PulseDot } from "./pulse-dot";

/* The top bar of the session screen in every arrangement: before a lesson opens (the screen is rendered on the server, so its arrangement uses CSS variables, not JS), and during the running
   lesson. It is not interactive except for exit and support. The exit button comes in two kinds: it returns to the course immediately (before a lesson opens, or after it has ended), and
   "إنهاء الحصة" (End the lesson) (`exit="end"`), which goes through the confirmation dialog in a running lesson.

   - `compact`: for orientation only. Exit is a back chevron at the start, then the student's position and the topic title (`heading`, in the lesson), and at the end
     the time left in the lesson; when the chat covers the bottom bar, the explanation status takes its place. Before the lesson: the course, the chapter, the preparation status and support; in the lesson:
     support and the explanation language are in the index sheet.
   - `wide`: a wider row. Exit is a capsule with its text, then the course prominent and the chapter dimmed; at the end the time left in the lesson (neutral ink, not
     `--error`), the explanation language as a label rather than a button (locked once the lesson opens), and support as a "مساعدة" (Help) capsule. The explanation status is in the control bar below the stage. */

/** What the exit button does: `leave` leaves the screen immediately, and `end` asks to end a running lesson */
type ExitKind = "leave" | "end";

/** The running lesson in the bar */
type InSession = {
  /** The student's position and the topic title (`StageHeading`) on `compact`; on `wide` it is above the stage, not here */
  heading: ReactNode;
  /** Time left in the lesson in seconds (rounded up to minutes); null means no line */
  secondsLeft: number | null;
  /** The explanation language locked for the lesson */
  language: Lang;
  /** The chat covers the bottom bar on `compact`: the explanation status is here instead of the time */
  chatPhase: Phase | null;
};

/* A bubble pointing at the support icon — decorative (aria-hidden), it disappears after 3 seconds, and the entry itself has a permanent name
   for the screen reader. It sits below the icon with its end on the icon's end so it does not leave the screen, and the arrow alone
   is centered on the icon. */
function SupportHint() {
  const t = useTranslations("Session");
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full z-30 flex justify-center">
        <span className="mt-[3px] h-2.5 w-2.5 rotate-45 rounded-[2px] bg-ink" />
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute end-0 top-full z-30 mt-2 whitespace-nowrap rounded-pill bg-ink px-3 py-1.5 text-xs font-bold text-ground shadow-lift"
      >
        {t("supportHint")}
      </span>
    </>
  );
}

const CHIP = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-pill bg-panel px-2.5 text-[0.8125rem] text-ink-2";

export function TopBar({
  phase,
  courseName,
  chapterNo,
  supportHint = false,
  exit = "leave",
  onExit,
  session,
}: {
  /** The preparation status before the lesson; during the lesson it is said in the control bar */
  phase: Phase;
  courseName: string;
  chapterNo: number;
  /** A bubble pointing at support */
  supportHint?: boolean;
  /** Which of the two buttons is drawn; `end` is for a running lesson only */
  exit?: ExitKind;
  /** `opener` is the button itself: focus returns to it when the confirmation dialog closes */
  onExit: (opener: HTMLElement) => void;
  session?: InSession;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const exitLabel = exit === "end" ? t("end") : t("exit");
  const minutes = session?.secondsLeft ? Math.ceil(session.secondsLeft / 60) : 0;
  const n = (chunks: ReactNode) => <strong className="font-semibold text-ink">{chunks}</strong>;

  return (
    <header className="flex shrink-0 items-center gap-1.5 pb-2 pe-3 ps-1.5 pt-[max(0.625rem,env(safe-area-inset-top))] compact:mx-auto compact:w-full compact:max-w-session-column wide:h-[4.25rem] wide:gap-4 wide:border-b wide:border-line wide:px-6 wide:py-0">
      <button
        type="button"
        data-tool="exit"
        onClick={(event) => onExit(event.currentTarget)}
        title={exitLabel}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-panel wide:w-auto wide:gap-2 wide:rounded-pill wide:border wide:border-line wide:pe-4 wide:ps-3 wide:text-sm wide:font-medium"
      >
        <Chevron className="h-5 w-5 ltr:rotate-90 rtl:-rotate-90 wide:h-[18px] wide:w-[18px]" />
        <span className="sr-only wide:not-sr-only">{exitLabel}</span>
      </button>

      {session?.heading}
      {/* The course and chapter: before the lesson in every arrangement, and in the lesson on `wide` only (the topic title takes their place on `compact`) */}
      <p className={`min-w-0 flex-1 items-baseline gap-1.5 wide:flex-none wide:gap-2.5 ${session ? "hidden wide:flex" : "flex"}`}>
        <span className="truncate text-xs text-ink-2 wide:text-[0.9375rem] wide:font-semibold wide:text-ink">{courseName}</span>
        <span className="shrink-0 text-xs text-ink-2 wide:text-sm">· {t("chapter", { number: number(chapterNo) })}</span>
      </p>
      {/* Before the lesson: "يجهّز الشرح…" (Preparing the explanation…) is a permanent live region */}
      {session ? null : (
        <p role="status" className="contents">
          {phase === "idle" ? null : (
            <span className={`${CHIP} wide:bg-transparent wide:px-0 wide:text-sm`}>
              <PulseDot live={false} pulse={phase === "connecting"} className="h-2 w-2" />
              {t(`phase.${phase}`)}
            </span>
          )}
        </p>
      )}
      <span aria-hidden="true" className="hidden flex-1 wide:block" />

      {session ? (
        <>
          {session.chatPhase !== null && session.chatPhase !== "idle" ? (
            /* Decoration on `compact`: the status is announced in the chat board (`AskStatus`) and in the bar when it returns */
            <p aria-hidden="true" className={`${CHIP} wide:hidden`}>
              <span className={`h-2 w-2 shrink-0 rounded-pill ${session.chatPhase === "live" ? "bg-live" : "bg-ink-2"}`} />
              {t(`phase.${session.chatPhase}`)}
            </p>
          ) : null}
          {minutes > 0 ? (
            <p
              className={`${CHIP} wide:h-auto wide:gap-2 wide:bg-transparent wide:px-0 wide:text-sm ${session.chatPhase !== null ? "hidden wide:inline-flex" : ""}`}
            >
              <ClockIcon className="h-4 w-4 shrink-0 wide:h-[18px] wide:w-[18px]" />
              <span className="wide:hidden">{t.rich("timeLeftChip", { count: minutes, countLabel: number(minutes), n })}</span>
              <span className="hidden wide:inline">{t.rich("timeLeftBar", { count: minutes, countLabel: number(minutes), n })}</span>
            </p>
          ) : null}
          {minutes > 0 ? <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-line wide:block" /> : null}
          <p className="hidden shrink-0 items-center gap-2 text-sm text-ink-2 wide:inline-flex">
            <GlobeIcon className="h-[18px] w-[18px]" />
            {t(`explainedIn.${session.language}`)}
          </p>
        </>
      ) : null}

      {/* Support is a link, not a floating disc (pattern 10: session controls in the bottom third), and it opens in a new tab so the lesson continues. In the lesson on
          `compact` it is in the index sheet, not here */}
      <span className={`relative shrink-0 ${session ? "hidden wide:flex" : "flex"}`}>
        <a
          href={whatsappHref(t("supportContext", { course: courseName, number: number(chapterNo) }))}
          target="_blank"
          rel="noopener noreferrer"
          title={t("supportLabel")}
          className="flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-panel wide:w-auto wide:gap-2 wide:border wide:border-line wide:px-4 wide:text-sm wide:font-medium wide:text-ink"
        >
          <WhatsappIcon className="h-[18px] w-[18px]" />
          {/* The full name for the screen reader on `compact`, and "مساعدة" (Help) visible on `wide` (the name matches what is seen) */}
          <span className="sr-only wide:hidden">{t("supportLabel")}</span>
          <span className="hidden wide:inline">{t("help")}</span>
        </a>
        {supportHint ? <SupportHint /> : null}
      </span>
    </header>
  );
}
