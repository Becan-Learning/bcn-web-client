"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type { Lang } from "@becan/player";
import { MicIcon } from "@/components/becan/icons";
import type { ChatTurn, ControlSummary } from "@/lib/session/ask-flow";
import { directionOf } from "@/i18n/direction";
import { firstSentence } from "./first-sentence";
import { LateLoadFailed } from "./late-load-failed";

/* What the student types is in any language (`dir="auto"`), and what the tutor says is in the session's language; in the panel only the first sentence of the tutor's reply shows
   (`firstSentence`), and its full text is in the announcement region for the screen reader. There is no fixed text here: all of it comes from `messages/`. */

type AskT = ReturnType<typeof useTranslations<"Session.ask">>;

export function AskTranscript({
  turns,
  lang,
  onRetry,
  announce = false,
  className,
}: {
  turns: ChatTurn[];
  lang: Lang;
  /** The «أعد الإرسال» (Resend) button on a failed question; without it there is no button (the announcement region) */
  onRetry?: (turn: number) => void;
  /** The permanent announcement region (`role="log"`, visually hidden) outside the chat panel: it stays drawn throughout the session, so every new line is announced,
      even if the panel opens or folds. The conversation visible in the panel has no `aria-live`, so a line is not announced twice. */
  announce?: boolean;
  className?: string;
}) {
  const t = useTranslations("Session.ask");
  const region = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  /* The newest is visible: the conversation scrolls to its end whenever the list height changes (a new line, a longer reply) or the panel height (the keyboard).
     By observation, not by an effect on every reply: the browser calls the observer after frame layout, so reading `scrollHeight` there costs nothing; in an effect it forced
     a synchronous layout at `answer_started` and `answer_ended` while the stage draws the answer in the same frame (4 to 23 ms on a 4× slower processor) */
  useEffect(() => {
    const box = region.current;
    const items = list.current;
    if (announce || !box || !items || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      box.scrollTop = box.scrollHeight;
    });
    observer.observe(items);
    observer.observe(box);
    return () => observer.disconnect();
  }, [announce]);
  const dir = directionOf(lang);
  return (
    <div
      ref={region}
      {...(announce ? { role: "log", "aria-label": t("transcript"), "aria-live": "polite" as const, className: "sr-only" } : { className: `overflow-y-auto ${className ?? ""}` })}
    >
      <ol ref={list} className="flex flex-col gap-2">
        {turns.map((turn) => (
          <li key={turn.turn} className="flex flex-col gap-2">
            <div className="max-w-[85%] self-start rounded-lg bg-surface-2 px-3 py-2 text-ink">
              <span className="sr-only">{t("you")}: </span>
              {turn.chip ? (
                <span dir="auto" className="mb-1 block text-sm text-ink-2">
                  <span className="sr-only">{t("chipAbout")}: </span>
                  {turn.chip.text.trim() || turn.chip.meaning || t("chipFallback")}
                </span>
              ) : null}
              {turn.spoken ? (
                <span className="flex items-start gap-2">
                  <MicIcon className="mt-1 h-4 w-4 shrink-0 text-ink-2" />
                  {/* A different key for the spoken text: a new element is added to the `role="log"` region so it is announced (replacing text in place is often not read) */}
                  {turn.text ? (
                    <span key="heard" dir="auto" className="whitespace-pre-wrap break-words">
                      <span className="sr-only">{t("voice.heard")} </span>
                      {turn.text}
                    </span>
                  ) : (
                    <span key="pending" className="text-ink-2">{turn.state === "waiting" ? t("voice.transcribing") : t("voice.noTranscript")}</span>
                  )}
                </span>
              ) : (
                <span dir="auto" className="whitespace-pre-wrap break-words">{turn.text}</span>
              )}
            </div>
            <div className="max-w-[85%] self-end rounded-lg border border-line bg-surface px-3 py-2 text-ink">
              <span className="sr-only">{t("tutor")}: </span>
              <TutorLine turn={turn} lang={lang} dir={dir} onRetry={onRetry} short={!announce} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TutorLine({
  turn,
  lang,
  dir,
  onRetry,
  short,
}: {
  turn: ChatTurn;
  lang: Lang;
  dir: "rtl" | "ltr";
  onRetry?: (turn: number) => void;
  /** The panel line: only the first sentence of the answer; the announcement region reads the whole answer */
  short: boolean;
}) {
  const t = useTranslations("Session.ask");
  /* A command the tutor carried out instead of answering (W7): a short line saying what happened, not a spoken answer waiting */
  if (turn.state === "handled") return turn.control ? <ControlLine control={turn.control} lang={lang} dir={dir} /> : null;
  if (turn.state === "waiting") return <span className="text-ink-2">{t("waiting")}</span>;
  if (turn.state === "answering") return <span className="text-ink-2">{t("answering")}</span>;
  if (turn.state === "refused" && turn.refusal) {
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span>{refusalText(t, turn, turn.refusal)}</span>
        {onRetry && turn.refusal === "unavailable" && turn.retryable ? <RetryButton turn={turn.turn} onRetry={onRetry} /> : null}
      </span>
    );
  }
  if (turn.state === "failed") {
    const failure = turn.failure ?? "unavailable";
    /* `livekit-client` did not load: a retry on the same page cannot recover, so the line offers a reload instead */
    if (failure === "load") return <LateLoadFailed />;
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span>{t(`failed.${failure}`)}</span>
        {onRetry && failure !== "closed" && failure !== "signed-out" && turn.retryable ? (
          <RetryButton turn={turn.turn} onRetry={onRetry} />
        ) : null}
      </span>
    );
  }
  return (
    <>
      {/* Only the first sentence in the panel and two lines at most; the full text is in the announcement region */}
      {short ? (
        <span lang={lang} dir={dir} className="line-clamp-2 break-words">{firstSentence(turn.answer ?? "")}</span>
      ) : (
        <span lang={lang} dir={dir} className="whitespace-pre-wrap break-words">{turn.answer}</span>
      )}
      {turn.interrupted ? <span className="mt-1 block text-sm text-ink-2">{t("interrupted")}</span> : null}
    </>
  );
}

/** A spoken question rejected with `unavailable`: it points to the mic (we heard nothing, or we heard and the tutor did not answer), not to «جرّب» (Try) with no button */
function refusalText(t: AskT, turn: ChatTurn, refusal: NonNullable<ChatTurn["refusal"]>): string {
  if (turn.spoken && refusal === "unavailable") return turn.text ? t("voice.refusedHeard") : t("voice.refusedUnheard");
  return t(`refused.${refusal}`);
}

function RetryButton({ turn, onRetry }: { turn: number; onRetry: (turn: number) => void }) {
  const t = useTranslations("Session.ask");
  return (
    <button type="button" onClick={() => onRetry(turn)} className="min-h-11 rounded-pill border border-line bg-surface px-4 font-semibold text-ink hover:bg-surface-2">
      {t("retry")}
    </button>
  );
}

function ControlLine({ control, lang, dir }: { control: ControlSummary; lang: Lang; dir: "rtl" | "ltr" }) {
  const t = useTranslations("Session.ask.control");
  switch (control.action) {
    case "jump":
      /* The lesson or topic title is content in the Explanation language, wrapped in its direction inside an interface sentence */
      return control.place ? (
        <span>{t.rich("jump", { place: control.place, tag: (chunks) => <bdi lang={lang} dir={dir}>{chunks}</bdi> })}</span>
      ) : (
        <span>{t("jumpSomewhere")}</span>
      );
    case "set_pace":
      return <span>{control.unchanged ? t(`pace_same.${control.pace}`) : t(`set_pace.${control.pace}`)}</span>;
    case "unsupported":
      return <span>{t(`unsupported.${control.what}`)}</span>;
    case "repeat_topic":
    case "resume":
    case "pause":
    case "end_session":
      return <span>{t(control.action)}</span>;
  }
}
