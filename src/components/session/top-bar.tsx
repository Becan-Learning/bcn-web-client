"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang } from "@becan/player";
import { Chevron, WhatsappIcon } from "@/components/becan/icons";
import { whatsappHref } from "@/lib/data/support";
import type { Phase } from "@/lib/session/screen-snapshot";
import { directionOf } from "@/i18n/direction";
import { PulseDot } from "./pulse-dot";
import { StageHeading } from "./stage-frame";
import type { Arrangement } from "./use-session-layout";

/* The top bar of the session screen: before a lesson opens (the screen is rendered on the server, so its layout uses the CSS variants, not JS), and during the running lesson. It is not
   interactive except for exit and support. The exit button comes in two kinds: it returns to the course immediately (before a lesson opens, or after it has ended), and
   "إنهاء الحصة" (End the lesson) (`exit="end"`), which goes through the confirmation dialog in a running lesson.

   - `wide`: one line aligned to the group under it (`.session-bar`): exit as a capsule with its text, the course, the student's position («الفصل 18 · الدرس 1 · الموضوع 2 من 3»), and support as a
     "مساعدة" (Help) capsule at the end. The topic title is not drawn (the Stage writes it): it stays as the screen's `h1` for the screen reader.
   - a portrait tablet and a phone: exit is a back chevron, then the position with the topic title under it; the tablet has support as an icon, and on a phone support is in the index sheet.
   - Before the lesson, in every layout: the course, the Chapter, the preparation status and support.

   A phone on its side and the full-screen board have no top bar in the lesson: the exit and the title are in the column beside the Stage (`SessionLayout`). */

/** What the exit button does: `leave` leaves the screen immediately, and `end` asks to end a running lesson */
type ExitKind = "leave" | "end";

/** The running lesson in the bar */
type InSession = {
  arrangement: Arrangement;
  /** The student's position, as much of it as this layout has room for */
  kicker: ReactNode;
  /** The topic title, the screen's only `h1` */
  title: string;
  /** The explanation language: the title is content in it */
  lang: Lang;
};

/** The exit button as a back chevron: in the top bar, and alone in the column beside the Stage on a phone on its side */
export function ExitButton({ exit, onExit, className = "" }: { exit: ExitKind; onExit: (opener: HTMLElement) => void; className?: string }) {
  const t = useTranslations("Session");
  const label = exit === "end" ? t("end") : t("exit");
  return (
    <button
      type="button"
      data-tool="exit"
      onClick={(event) => onExit(event.currentTarget)}
      title={label}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-panel wide:w-auto wide:gap-2 wide:rounded-pill wide:border wide:border-line wide:pe-4 wide:ps-3 wide:text-sm wide:font-medium ${className}`}
    >
      <Chevron className="h-5 w-5 ltr:rotate-90 rtl:-rotate-90 wide:h-[18px] wide:w-[18px]" />
      <span className="sr-only wide:not-sr-only">{label}</span>
    </button>
  );
}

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
  const inWide = session?.arrangement === "wide";

  return (
    <header className="session-bar flex shrink-0 items-center gap-1.5 wide:gap-4 wide:border-b wide:border-line tablet:gap-2.5">
      <ExitButton exit={exit} onExit={onExit} />

      {session && !inWide ? <StageHeading kicker={session.kicker} title={session.title} lang={session.lang} beside={false} /> : null}
      {session && inWide ? (
        <h1 lang={session.lang} dir={directionOf(session.lang)} className="sr-only">{session.title}</h1>
      ) : null}
      {/* The course and the Chapter before the lesson, and on `wide` the course with the student's position in the lesson */}
      {session && !inWide ? null : (
        <p className="flex min-w-0 flex-1 items-baseline gap-1.5 wide:gap-2.5">
          <span className="truncate text-xs text-ink-2 wide:text-[0.9375rem] wide:font-semibold wide:text-ink">{courseName}</span>
          <span className="shrink-0 text-xs text-ink-2 wide:text-sm">{session ? session.kicker : <>· {t("chapter", { number: number(chapterNo) })}</>}</span>
        </p>
      )}
      {/* Before the lesson: "يجهّز الشرح…" (Preparing the explanation…) is a permanent live region */}
      {session ? null : (
        <p role="status" className="contents">
          {phase === "idle" ? null : (
            <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-pill bg-panel px-2.5 text-[0.8125rem] text-ink-2 wide:bg-transparent wide:px-0 wide:text-sm">
              <PulseDot live={false} pulse={phase === "connecting"} className="h-2 w-2" />
              {t(`phase.${phase}`)}
            </span>
          )}
        </p>
      )}

      {/* Support is a link, not a floating disc (pattern 10: session controls in the bottom third), and it opens in a new tab so the lesson continues. In the lesson on
          a phone it is in the index sheet, not here */}
      <span className={`relative shrink-0 ${session ? "hidden wide:flex tablet:flex" : "flex"}`}>
        <a
          href={whatsappHref(t("supportContext", { course: courseName, number: number(chapterNo) }))}
          target="_blank"
          rel="noopener noreferrer"
          title={t("supportLabel")}
          className="flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-panel wide:w-auto wide:gap-2 wide:border wide:border-line wide:px-4 wide:text-sm wide:font-medium wide:text-ink tablet:border tablet:border-line tablet:text-ink"
        >
          <WhatsappIcon className="h-[18px] w-[18px]" />
          {/* The full name for the screen reader where only the icon is drawn, and "مساعدة" (Help) visible on `wide` (the name matches what is seen) */}
          <span className="sr-only wide:hidden">{t("supportLabel")}</span>
          <span className="hidden wide:inline">{t("help")}</span>
        </a>
        {supportHint ? <SupportHint /> : null}
      </span>
    </header>
  );
}
