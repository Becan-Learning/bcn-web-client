"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import type { SessionSnapshot } from "@becan/player";
import { CloseIcon, MicIcon } from "@/components/becan/icons";
import { capQuestion, type AskFlow, type AskState, type VoiceFailure } from "@/lib/session/ask-flow";
import type { LinkFailure, LinkState, TutorLink } from "@/lib/session/tutor-link";
import type { CoreAsk } from "@/lib/session/session-core";
import { LateLoadFailed } from "./late-load-failed";
import { useAskState } from "./use-ask-state";

/* «اسأل» (Ask) (W4, W6): one «اسأل» button in the bar's capsule opens the chat panel and puts focus in the input box (what comes from the box's focus is an
   intent that pauses the explanation and readies the tutor, ADR 0003); the choice between typing and voice is inside the panel: an input box, a mic button «اسأل بالصوت» (Ask by voice),
   and «أرسل» (Send). The slide selected by tapping the stage and the discussion's conversation sit above the box, and the box opens with the panel alone when the student taps a part of
   the stage or starts a discussion.

   The spoken question (W6): the mic button pauses the explanation and readies the tutor and the permission («نجهّز…», "Getting ready…"), then the recorder («ألغِ» (Cancel), the pulse, «أرسل سؤالك» (Send your question)
   with the mic live) takes the place of the input row inside the panel, not the capsule; «أرسل سؤالك» is then the only amber button on the screen. Mic errors (permission,
   no device) are said in the status line at the bottom of the panel, and typing is always the alternative.

   The cap (W8): when the live answers run out (or the session is closed, `AskState.blocked`) the box, both mic buttons and «أرسل» are disabled and the
   reason is said in the status region. The Live answer cap's own reason, and the count under the box, belong to `LiveAnswerNotice`. «كمّل» (Continue) and the bar's other
   tools are outside this component, so they keep working. */

const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2";

type AskT = ReturnType<typeof useTranslations<"Session.ask">>;

/** The reason a spoken question failed, as text: mic errors are under `voice.failed` and link errors under `failed` (W4 texts) */
function failureText(t: AskT, failure: Exclude<VoiceFailure, "load">): string {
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

/** What the «اسأل» (Ask) status says now, from the question and the tutor's link */
type AskStatusState = {
  /** The line; null when there is nothing to say */
  text: string | null;
  /** `livekit-client` did not load: only a reload recovers, so the line gives way to the message with its reload button (`LateLoadFailed`) */
  loadFailed: boolean;
  /** The browser blocks playback until the student presses */
  audioBlocked: boolean;
};

function useAskStatus(flow: AskFlow, link: TutorLink): AskStatusState {
  const t = useTranslations("Session.ask");
  const linkState = useSyncExternalStore(link.subscribe, link.state, link.state);
  const audioBlocked = useSyncExternalStore(link.subscribe, link.audioBlocked, () => false);
  const { voice, blocked } = useAskState(flow);
  const failure = failureOf({ voice, blocked }, linkState);
  const text = () => {
    if (failure === "load") return null;
    if (voice.phase === "getting-ready") return t("voice.gettingReady");
    if (voice.phase === "listening") return t("voice.listening");
    if (blocked && blocked !== "live_answers_used_up") return t(`blocked.${blocked}`);
    if (failure) return failureText(t, failure);
    return linkState.state === "getting-ready" ? t("gettingReady") : null;
  };
  return { text: text(), loadFailed: failure === "load", audioBlocked };
}

/** Why a question failed, or null: a spoken question's own reason, else the link's. Nothing while a spoken question is in progress, or where questions are closed (that reason is said instead) */
function failureOf({ voice, blocked }: Pick<AskState, "voice" | "blocked">, link: LinkState): VoiceFailure | LinkFailure | null {
  if (voice.phase === "getting-ready" || voice.phase === "listening") return null;
  if (blocked && blocked !== "live_answers_used_up") return null;
  if (voice.phase === "failed") return blocked && voice.failure === "load" ? null : (voice.failure ?? null);
  if (link.state !== "failed") return null;
  return blocked && link.failure === "load" ? null : link.failure;
}

const noAsk = { subscribe: () => () => {}, state: (): LinkState => IDLE, audioBlocked: () => false };
const IDLE: LinkState = { state: "idle" };

/** What the student must see or press, as a key that changes with it; null when there is nothing. The chat panel opens for a new one (`useChatPanel`), so a failure or an answer waiting to be heard
    that arrives while the panel is closed is not missed. "Getting ready" is not one: nothing is asked of the student. */
export function useAskAlert(ask: CoreAsk | null): string | null {
  const link = ask?.link ?? noAsk;
  const linkState = useSyncExternalStore(link.subscribe, link.state, link.state);
  const audioBlocked = useSyncExternalStore(link.subscribe, link.audioBlocked, () => false);
  const failure = failureOf(useAskState(ask?.flow ?? null), linkState);
  return audioBlocked ? "audio" : failure;
}

/** The permanent live region of the «اسأل» (Ask) status, outside the panel and visually hidden: it is in the page before its text is, so every message is announced, the one that opens the panel
    included (a region that mounts with its text is not read reliably). The line in the panel is not live, so nothing is announced twice. */
export function AskStatusAnnouncer({ flow, link }: { flow: AskFlow; link: TutorLink }) {
  const t = useTranslations("Session.ask");
  const { text, audioBlocked } = useAskStatus(flow, link);
  return (
    <p role="status" data-ask-status="" className="sr-only">
      {audioBlocked ? t("hearAnswer") : text}
    </p>
  );
}

/** The «اسأل» (Ask) status in the chat panel: its line, the reload when the code did not load, and the «اضغط لتسمع الإجابة» (Tap to hear the answer) button when the browser blocks playback. Plus
    the focus move when the panel row switches with the spoken question. */
export function AskStatus({ flow, link }: { flow: AskFlow; link: TutorLink }) {
  const t = useTranslations("Session.ask");
  const { text, loadFailed, audioBlocked } = useAskStatus(flow, link);
  const { voice } = useAskState(flow);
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

  if (!text && !loadFailed && !audioBlocked) return null;
  return (
    <div className="flex shrink-0 flex-col items-center gap-2 text-center text-[0.8125rem] leading-snug text-ink-2">
      {text ? <p>{text}</p> : null}
      {loadFailed ? <LateLoadFailed /> : null}
      {audioBlocked ? (
        <button
          type="button"
          onClick={() => link.unlockAudio()}
          className="min-h-11 rounded-pill border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-2"
        >
          {t("hearAnswer")}
        </button>
      ) : null}
    </div>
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
                setText(capQuestion(text, event.target.value));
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
