"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang, SessionSnapshot } from "@becan/player";
import { CloseIcon, MicIcon } from "@/components/becan/icons";
import type { AskFlow, AskState, ChatTurn, ControlSummary, VoiceFailure } from "@/lib/session/ask-flow";
import type { TutorLink } from "@/lib/session/tutor-link";
import { directionOf } from "@/i18n/direction";
import { firstSentence } from "./first-sentence";

/* «اسأل» (Ask) (W4, W6): one «اسأل» button in the bar's capsule opens the chat panel and puts focus in the input box (what comes from the box's focus is an
   intent that pauses the explanation and readies the tutor, ADR 0003); the choice between typing and voice is inside the panel: an input box, a mic button «اسأل بالصوت» (Ask by voice),
   and «أرسل» (Send). The slide selected by tapping the stage and the discussion's conversation sit above the box, and the box opens with the panel alone when the student taps a part of
   the stage or starts a discussion.

   The spoken question (W6): the mic button pauses the explanation and readies the tutor and the permission («نجهّز…», "Getting ready…"), then the recorder («ألغِ» (Cancel), the pulse, «أرسل سؤالك» (Send your question)
   with the mic live) takes the place of the input row inside the panel, not the capsule; «أرسل سؤالك» is then the only amber button on the screen. Mic errors (permission,
   no device) are said in the status line above the capsule, and typing is always the alternative.

   The cap (W8): when the live answers run out (or time is refused and closed, `AskState.blocked`) the box, both mic buttons and «أرسل» are disabled and the
   reason is said in the status region, and a cap with a known count shows its count under the box («باقي لك…» (You have … left); with no cap, nothing). «كمّل» (Continue) and the bar's other
   tools are outside this component, so they keep working.

   What the student types is in any language (`dir="auto"`), and what the tutor says is in the session's language; in the panel only the first sentence of the tutor's reply shows
   (`firstSentence`), and its full text is in the announcement region for the screen reader. There is no fixed text here: all of it comes from `messages/`. */

const EMPTY: AskState = { turns: [], voice: { phase: "idle" }, blocked: null };
const never = () => () => {};

/** The conversation state from the frame; before the frame is created (the room contract loads first) an empty conversation */
export function useAskState(flow: AskFlow | null): AskState {
  return useSyncExternalStore(flow?.subscribe ?? never, flow?.state ?? (() => EMPTY), () => EMPTY);
}

const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2";

type AskT = ReturnType<typeof useTranslations<"Session.ask">>;

/** The reason a spoken question failed, as text: mic errors are under `voice.failed` and link errors under `failed` (W4 texts) */
function failureText(t: AskT, failure: VoiceFailure): string {
  switch (failure) {
    case "denied":
    case "no-device":
    case "busy":
    case "not-ready":
      return t(`voice.failed.${failure}`);
    case "closed":
    case "unavailable":
    case "timeout":
    case "signed-out":
      return t(`failed.${failure}`);
  }
}

/** Is the spoken question being prepared or listening? Then «ألغِ» (Cancel) and «أرسل سؤالك» (Send your question) replace the input row in the panel */
export function isVoiceBusy(state: AskState): boolean {
  return state.voice.phase === "getting-ready" || state.voice.phase === "listening";
}

/** The mic button in the input row: the question by voice (W6). Outlined, since the amber one is in the bar («اسأل» (Ask) or «كمّل» (Continue)). */
function AskMicButton({ flow, blocked }: { flow: AskFlow; blocked: boolean }) {
  const t = useTranslations("Session.ask");
  return (
    <button
      type="button"
      data-ask="mic"
      onClick={() => flow.listen()}
      disabled={blocked}
      aria-label={t("voice.ask")}
      title={t("voice.ask")}
      className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-pill border border-line bg-surface text-ink transition-colors hover:bg-surface-2 disabled:opacity-60"
    >
      <MicIcon className="h-5 w-5" />
    </button>
  );
}

/** During the spoken question it replaces the input row in the panel: «ألغِ» (Cancel), the listening indicator, and «أرسل سؤالك» (Send your question) when the tutor is listening. */
function AskRecorder({ flow }: { flow: AskFlow }) {
  const t = useTranslations("Session.ask");
  const { voice } = useAskState(flow);
  const listening = voice.phase === "listening";
  return (
    <div className="flex h-12 w-full items-center gap-3">
      <button
        type="button"
        data-ask="cancel"
        onClick={() => flow.cancelVoice()}
        aria-label={t("voice.cancel")}
        title={t("voice.cancel")}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill border border-line text-ink-2 transition-colors hover:border-ink-2 hover:text-ink"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
      {/* The green pulse «happening now» while listening, and dim while preparing; the text is in the status line above the capsule */}
      <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2">
        <span className={`h-3 w-3 shrink-0 rounded-pill bg-live ${listening ? "motion-safe:animate-pulse" : "opacity-40"}`} />
        <span className={`h-[3px] min-w-0 flex-1 rounded-pill ${listening ? "bg-ink-2" : "bg-line"}`} />
      </span>
      {listening ? (
        <button
          type="button"
          data-ask="send"
          onClick={() => flow.sendVoice()}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-pill bg-pressable px-4 text-sm font-semibold text-on-pressable transition-colors hover:bg-pressable/90"
        >
          <MicIcon className="h-4 w-4 shrink-0" />
          {t("voice.send")}
        </button>
      ) : null}
    </div>
  );
}

/** The «اسأل» (Ask) status line above the capsule (`role="status"`, always drawn and hidden when empty with `sr-only`, so it stays in the accessibility tree), and the
    «اضغط لتسمع الإجابة» (Tap to hear the answer) button when the browser blocks playback. Plus the focus move when the panel row switches with the spoken question. */
export function AskStatus({ flow, link }: { flow: AskFlow; link: TutorLink }) {
  const t = useTranslations("Session.ask");
  const linkState = useSyncExternalStore(link.subscribe, link.state, link.state);
  const audioBlocked = useSyncExternalStore(link.subscribe, link.audioBlocked, () => false);
  const { voice, blocked } = useAskState(flow);
  const region = useRef<HTMLParagraphElement>(null);
  /* The spoken question swaps the panel row (typing and mic ↔ the recorder), so what held focus disappears: focus moves to the button that succeeds it (it does not fall to
     `body`), and on return to idle to the mic button in the panel, or to the box if the mic is disabled */
  const was = useRef(voice.phase);
  useEffect(() => {
    const before = was.current;
    was.current = voice.phase;
    if (before === voice.phase) return;
    const find = (name: string) => document.querySelector<HTMLElement>(`[data-ask="${name}"]:not(:disabled)`);
    /* Focus on something other than `body` and other than the cancel button we moved it to is deliberate (another button): it is not pulled away */
    const active = document.activeElement;
    if (active && active !== document.body && active !== find("cancel")) return;
    if (voice.phase === "getting-ready") find("cancel")?.focus();
    else if (voice.phase === "listening") find("send")?.focus();
    else (find("mic") ?? find("input"))?.focus();
  }, [voice.phase]);

  return (
    <>
      <p ref={region} role="status" className="min-h-0 empty:sr-only">
        {voice.phase === "getting-ready"
          ? t("voice.gettingReady")
          : voice.phase === "listening"
            ? t("voice.listening")
            : blocked
              ? t(`blocked.${blocked}`)
              : voice.phase === "failed"
              ? failureText(t, voice.failure)
              : linkState.state === "getting-ready"
                ? t("gettingReady")
                : linkState.state === "failed"
                  ? t(`failed.${linkState.failure}`)
                  : null}
      </p>
      {audioBlocked ? (
        <button
          type="button"
          onClick={() => link.unlockAudio()}
          className="min-h-11 rounded-pill border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-2"
        >
          {t("hearAnswer")}
        </button>
      ) : null}
    </>
  );
}

/** The input box in the chat panel: the slide selected by tapping the stage, the field and «أرسل» (Send), and the remaining live answers. */
export function AskComposer({
  flow,
  snapshot,
  text,
  onText,
}: {
  flow: AskFlow;
  snapshot: SessionSnapshot;
  /** The draft lives in the screen, not here: it stays if the panel is closed and reopened (Escape, ×, or folding when the discussion ends) */
  text: string;
  onText: (text: string) => void;
}) {
  const t = useTranslations("Session.ask");
  const setText = onText;
  /* Focusing the box is an intent, unlike the window or tab returning to focus while the box itself is focused: that does not call the tutor
     and does not open a discussion. The window's return is marked until its cycle ends, and a click, touch or key on the box is always an intent. */
  const regained = useRef(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onBlur = () => {
      regained.current = true;
    };
    const onFocus = () => {
      timer = setTimeout(() => {
        regained.current = false;
      }, 0);
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      clearTimeout(timer);
    };
  }, []);
  const intent = () => {
    regained.current = false;
  };
  const state = useAskState(flow);
  const { blocked } = state;
  const chip = snapshot.chip;
  const canSend = blocked === null && (text.trim() !== "" || chip !== null);
  const chipLabel = chip ? chip.text.trim() || chip.meaning || t("chipFallback") : "";

  return (
    <form
      aria-label={t("form")}
      noValidate
      className="flex shrink-0 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (flow.send(text)) setText("");
      }}
    >
      {chip ? (
        <div className="flex">
          <span className="inline-flex max-w-full items-center gap-1 rounded-pill border border-line bg-surface-2 ps-3 text-sm text-ink">
            <span className="sr-only">{t("chipAbout")}</span>
            <span dir="auto" className="min-w-0 max-w-[16rem] truncate">{chipLabel}</span>
            <button
              type="button"
              aria-label={t("removeChip", { text: chipLabel })}
              onClick={() => flow.removeChip()}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:text-ink"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </span>
        </div>
      ) : null}
      {/* During the spoken question there is no typing: «ألغِ» (Cancel) and «أرسل سؤالك» (Send your question) take the place of the row */}
      {isVoiceBusy(state) ? (
        <AskRecorder flow={flow} />
      ) : (
        <div className="flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("label")}</span>
            <input
              data-ask="input"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                flow.typing();
              }}
              onPointerDown={intent}
              onTouchStart={intent}
              onKeyDown={intent}
              onFocus={() => {
                if (!regained.current) flow.focus();
              }}
              disabled={blocked !== null}
              dir="auto"
              autoComplete="off"
              enterKeyHint="send"
              placeholder={blocked ? t("placeholderBlocked") : chip ? t("placeholderChip") : t("placeholder")}
              className="h-12 w-full min-w-0 rounded-pill border border-line bg-ground px-4 text-ink placeholder:text-ink-2 disabled:opacity-60"
            />
          </label>
          <AskMicButton flow={flow} blocked={blocked !== null} />
          {/* Outlined: the amber one is in the bar («اسأل» (Ask) or «كمّل» (Continue)) */}
          <button type="submit" disabled={!canSend} className={`${SECONDARY} shrink-0 disabled:opacity-60`}>{t("send")}</button>
        </div>
      )}
    </form>
  );
}

/** «باقي لك N إجابات حيّة» (You have N live answers left) in the chat panel's header. The count comes from the core (it matches the server's count: the session's opening, then every `answer_started`); with no cap or
    after the lock, nothing */
export function useLiveAnswersLeft(snapshot: SessionSnapshot | null, blocked: boolean): string | null {
  const t = useTranslations("Session.ask");
  const format = useFormatter();
  const left = snapshot?.liveAnswersLeft ?? null;
  if (left === null || left <= 0 || blocked) return null;
  return t("left", { count: left, countLabel: format.number(left, { numberingSystem: "latn" }) });
}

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
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span>{t(`failed.${turn.failure ?? "unavailable"}`)}</span>
        {onRetry && turn.failure !== "closed" && turn.failure !== "signed-out" && turn.retryable ? (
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
