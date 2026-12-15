"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { parseNumber, titleIn, type CheckpointView, type Lang, type Pace, type SessionSnapshot } from "@becan/player";
import { BecanGlyph } from "@/components/becan/becan-face";
import { ChatIcon, CheckIcon, PauseIcon, PlayIcon } from "@/components/becan/icons";
import { isPausable, isSpeaking, offersContinue, type Phase } from "@/lib/session/screen-snapshot";
import { directionOf } from "@/i18n/direction";
import { canRestartAtNewPace } from "./session-outline";
import { AFTER_TRANSIENT, focusFirst } from "./focus-fallback";
import { PulseDot } from "./pulse-dot";

/* The session's buttons: what is shown is derived from the session snapshot alone (`useSituation`), and `ControlsBar` (`controls-bar.tsx`) arranges it in every arrangement.
   Here are the model and the buttons themselves.

   The greeting waits for a start or a resume, the end of a lesson waits for a continue, a comprehension question waits for a tap on the stage or a number in the field, and the end of the Chapter
   returns to the course. The situation buttons have a short visible label (`Session.short.*`) and their full name in `aria-label` and `title`. The transient buttons
   («ارجع لمكانك» (Go back to your place), «أعد الموضوع» (Replay the topic)) come before the permanent ones, and if one disappears while it holds focus, focus moves to «وقّف» (Pause) or «اسأل» (Ask).

   One amber button at any moment (pattern 8): what the student advances with now («ابدأ» (Start), «كمّل» (Continue), «الدرس التالي» (Next lesson)…); and when the situation asks
   for nothing, «اسأل» (Ask) becomes the amber one. During the spoken question «أرسل سؤالك» (Send your question) in the chat panel is the only amber button, so what is in the bar drops
   to outlined. */

export type SessionActions = {
  start: () => void;
  continue: () => void;
  startOver: () => void;
  togglePause: () => void;
  skip: () => void;
  answerChoice: (key: string) => void;
  answerNumber: (value: number, text: string) => void;
  /** Recreates the session in place after a failure in the core (with no new `POST /sessions`) */
  retry: () => void;
  backToCourse: () => void;
  /** A jump to the start of a lesson (with its intro) or a topic (without an intro) */
  jump: (to: { lesson: string; topic?: string }) => Promise<boolean>;
  /** «ارجع لمكانك» (Go back to your place): shown after a jump, and the core withdraws it after ten seconds */
  back: () => void;
  /** The session's pace from the next topic */
  setPace: (pace: Pace) => void;
  restartTopic: () => void;
};

/** The bar's tools: the chat panel («اسأل» (Ask)), the slides and the outline. `opener` gets focus back on close. */
export type SessionTools = {
  /** The chat panel is open */
  chat: boolean;
  onChat: (opener: HTMLElement) => void;
  slides: boolean;
  onSlides: () => void;
  /** Opens the outline (its button on mobile, and «اختر درسًا» (Choose a lesson) at the end of the Chapter); with no outline there is no button */
  onOutline?: (opener: HTMLElement) => void;
};

/** «اسأل» (Ask) in the bar (W4, W6): what the button needs from the question state, and its status line. Typing and voice are inside the panel, not here. */
type AskSlot = {
  /** No live answers (W8): the button dims, and still opens the panel so the reason and the conversation can be seen */
  blocked: boolean;
  /** A spoken question is being prepared or listened to: «أرسل سؤالك» (Send your question) in the panel is the only amber button, so what is in the bar is outlined */
  recording: boolean;
  /** The status region (`role="status"`) and the «اضغط لتسمع الإجابة» (Tap to hear the answer) button */
  status: ReactNode;
};

/** What all the session's bars take */
export type ControlsProps = {
  snapshot: SessionSnapshot;
  /** The Explanation language — the choice buttons and the number field are content in its language, not the interface language */
  lang: Lang;
  actions: SessionActions;
  tools: SessionTools;
  ask?: AskSlot;
  /** The explanation status («يشرح الآن» (Explaining now), «متوقّف» (Paused)…) */
  phase: Phase;
  /** A jump from the outline that the core rejected and the position did not change */
  jumpFailed: boolean;
  /** «كمّل» (Continue) for the discussion is in the open chat panel, not in the bar, so the amber button is not repeated */
  continueInChat?: boolean;
};

type Tone = "main" | "secondary";

/** A button the situation asks for now */
type SituationButton = {
  key: string;
  tone: Tone;
  /** The full name: `aria-label` and `title` */
  label: string;
  /** The short visible label */
  text: string;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
  /** Appears and disappears with the session state: if it disappears while it holds focus, focus moves to a permanent button */
  transient?: boolean;
};

/** What is shown in the bar now, derived from the snapshot */
export type Situation = {
  /** The situation buttons: the transient first, then the permanent, with the amber last */
  buttons: SituationButton[];
  /** A comprehension question is waiting for the answer */
  checkpoint: CheckpointView | null;
  /** «أجب» (Answer) in the number field is amber: no «كمّل» (Continue) above it and no spoken question */
  answerPrimary: boolean;
  /** The session is running: after its end (time or idleness) the core rejects every command */
  live: boolean;
  askable: boolean;
  /** «اسأل» (Ask) is the amber one: no situation action, no spoken question, and the panel is closed */
  askPrimary: boolean;
  /** Audio that can be paused now and no open discussion: the «وقّف/شغّل» (Pause/Play) button, otherwise the Becan face */
  showPause: boolean;
  speaking: boolean;
};

export function useSituation({ snapshot, lang, actions, tools, ask, continueInChat = false }: ControlsProps): Situation {
  const t = useTranslations("Session");
  const { phase, playback } = snapshot;
  const checkpoint = playback?.checkpoint ?? null;
  const awaiting = phase === "checkpoint" && checkpoint?.awaiting === true;
  const chapterFinished = phase === "greeting" && snapshot.resume?.finished === true;
  const live = snapshot.ended === null && phase !== "time-up";
  const navigable = tools.onOutline !== undefined && live;
  /* An open discussion (ADR 0009): the explanation is paused and resumes only with «كمّل» (Continue). In the topic, the intro and a comprehension question the bar offers «كمّل» instead of «شغّل» (Play);
     in the greeting and the ends of the lesson and the Chapter, their primary button keeps its meaning (it ends the discussion and then does what it does) */
  const discussing = offersContinue(snapshot);
  const askable = ask !== undefined && live;
  const recording = askable && ask.recording;
  const main: Tone = recording ? "secondary" : "main";

  const buttons: SituationButton[] = [];
  let primary = false;
  const goOn = () => {
    primary = true;
    if (!continueInChat) buttons.push({ key: "go-on", tone: main, label: t("continue"), text: t("continue"), onClick: actions.continue, transient: true });
  };
  if (canRestartAtNewPace(snapshot)) {
    buttons.push({ key: "restart", tone: "secondary", label: t("restartTopic"), text: t("short.restartTopic"), onClick: actions.restartTopic, transient: true });
  }
  if (snapshot.back) {
    buttons.push({ key: "back", tone: "secondary", label: t("backToPlace"), text: t("short.backToPlace"), onClick: actions.back, transient: true });
  }
  const startOver = (tone: Tone): SituationButton => ({ key: "over", tone, label: t("startLessonOver"), text: t("short.startLessonOver"), onClick: actions.startOver });
  /* The greeting: no resume gives «ابدأ» (Start); a resume gives «كمّل» (Continue) or replaying the lesson; and a finished Chapter gives «اختر درسًا» (Choose a lesson) from the outline or replaying the lesson */
  if (phase === "greeting" && !snapshot.resume) {
    primary = true;
    buttons.push({ key: "begin", tone: main, label: t("begin"), text: t("short.begin"), onClick: actions.start });
  }
  if (phase === "greeting" && snapshot.resume && !snapshot.resume.finished) {
    primary = true;
    buttons.push(startOver("secondary"), { key: "continue", tone: main, label: t("continueFrom"), text: t("short.continueFrom"), onClick: actions.continue });
  }
  if (chapterFinished) {
    primary = true;
    if (navigable) {
      buttons.push(startOver("secondary"), {
        key: "choose",
        tone: main,
        label: t("chooseLesson"),
        text: t("short.chooseLesson"),
        onClick: (event) => tools.onOutline?.(event.currentTarget),
      });
    } else {
      buttons.push(startOver(main));
    }
  }
  if (phase === "lesson-end") {
    primary = true;
    buttons.push({
      key: "next",
      tone: main,
      label: snapshot.next ? t("nextLesson", { lesson: titleIn(snapshot.next.title, lang, snapshot.next.slug) }) : t("continue"),
      text: snapshot.next ? t("short.nextLesson") : t("continue"),
      onClick: actions.continue,
    });
  }
  if (phase === "chapter-end") {
    primary = true;
    buttons.push({ key: "course", tone: main, label: t("backCourse"), text: t("short.backCourse"), onClick: actions.backToCourse });
  }
  if (discussing && !awaiting) goOn();
  if (awaiting && checkpoint) {
    if (checkpoint.type === "number" && checkpoint.field) primary = true;
    buttons.push({ key: "skip", tone: "secondary", label: t("skip"), text: t("short.skip"), onClick: actions.skip });
    if (discussing) goOn();
  }

  return {
    buttons,
    checkpoint: awaiting ? checkpoint : null,
    answerPrimary: !discussing && !recording,
    live,
    askable,
    askPrimary: askable && !recording && !primary && !tools.chat,
    showPause: isPausable(snapshot) && snapshot.discussion === null,
    speaking: isSpeaking(snapshot),
  };
}

/* ————— The shared parts ————— */

/** The wrapper of every bar: a named group, and the first-session tour's anchor when there is no «وقّف» (Pause) button */
export function ControlsGroup({ className, children }: { className: string; children: ReactNode }) {
  const t = useTranslations("Session");
  return (
    <div role="group" aria-label={t("controls")} data-tour="controls" data-controls="" className={className}>
      {children}
    </div>
  );
}

/** A transient button that disappeared while it held focus: focus goes to a permanent button in the same bar («وقّف» (Pause), then «اسأل» (Ask), then «السلايدات» (Slides)), not to `body` */
function focusSteady(from: HTMLElement) {
  focusFirst(AFTER_TRANSIENT, from.closest("[data-controls]"));
}

/** A situation button: its word is short, and its full name `label` is in `aria-label` and `title`; amber for the primary one and outlined for the others. Its long text wraps. */
function Pill({
  tone,
  label,
  ref,
  children,
  ...props
}: React.ComponentProps<"button"> & { tone: Tone; label: string }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className="group/pill flex min-h-11 max-w-full shrink-0 items-center justify-center rounded-pill focus-visible:outline-none"
    >
      <span
        className={`inline-flex min-h-11 w-full max-w-full items-center justify-center rounded-pill px-5 py-1 text-center text-[0.9375rem] font-semibold leading-tight transition-colors group-focus-visible/pill:outline-2 group-focus-visible/pill:outline-offset-2 group-focus-visible/pill:outline-ring ${
          tone === "main"
            ? "bg-pressable text-on-pressable group-hover/pill:bg-pressable/90"
            : "border border-line text-ink group-hover/pill:bg-surface-2"
        }`}
      >
        {children}
      </span>
    </button>
  );
}

/** A button that appears and disappears with the session state. If it disappears while it holds focus, focus is moved before it is removed from the tree, so it does not fall. */
function TransientButton(props: React.ComponentProps<typeof Pill>) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => {
    if (ref.current && document.activeElement === ref.current) focusSteady(ref.current);
  }, []);
  return <Pill ref={ref} {...props} />;
}

/** A situation button from the model */
export function SituationPill({ button }: { button: SituationButton }) {
  const Button = button.transient ? TransientButton : Pill;
  return (
    <Button tone={button.tone} label={button.label} onClick={button.onClick}>
      {button.text}
    </Button>
  );
}

/** «وقّف/شغّل» (Pause/Play): an outlined circle, 64px on the bottom bar's surface and beside the board, and 56px on the `wide` surface */
export function PlayPause({ speaking, onToggle }: { speaking: boolean; onToggle: () => void }) {
  const t = useTranslations("Session");
  const icon = "h-6 w-6 wide:h-[22px] wide:w-[22px]";
  const name = speaking ? t("pause") : t("play");
  return (
    <button
      data-session-pause
      data-tour="pause"
      type="button"
      onClick={onToggle}
      aria-label={name}
      title={name}
      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-pill border-[1.5px] border-ink bg-panel text-ink transition-[transform,background-color] hover:bg-surface motion-safe:active:scale-95 wide:h-14 wide:w-14 wide:bg-transparent"
    >
      {speaking ? <PauseIcon className={icon} /> : <PlayIcon className={icon} />}
    </button>
  );
}

/** Nothing can be paused: the Becan face in place of «وقّف» (Pause) and at its size, it speaks while a clip is heard */
export function TutorGlyph({ speaking }: { speaking: boolean }) {
  return (
    <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center text-ink-2 wide:h-14 wide:w-14">
      <BecanGlyph speaking={speaking} className="h-8 w-10 wide:h-7 wide:w-9" />
    </span>
  );
}

/** The explanation status: a calm green pulse (2.6s) and «يشرح الآن» (Explaining now) during the explanation only, and a neutral dot otherwise, and `sub` is a line under it. */
export function PhaseStatus({ phase, sub = null, ref }: { phase: Phase; sub?: string | null; ref?: Ref<HTMLParagraphElement> }) {
  const t = useTranslations("Session");
  const live = phase === "live";
  const label = phase === "idle" ? "" : t(`phase.${phase}`);
  return (
    <p ref={ref} role="status" className="flex min-w-0 items-center gap-3">
      {label ? <PulseDot live={live} pulse={live || phase === "connecting"} className="h-2.5 w-2.5" /> : null}
      <span className="flex min-w-0 flex-col leading-snug">
        <span className={`text-sm font-semibold ${live ? "text-live" : "text-ink"}`}>{label}</span>
        {sub ? <span className="text-xs text-ink-2">{sub}</span> : null}
      </span>
    </p>
  );
}

/** Is the pace menu shown: two or more paces in the session (ADR 0019). With one pace there is no choice, so no menu and no slot for it in the bar. */
export const offersPaces = (snapshot: Pick<SessionSnapshot, "paces">): boolean => snapshot.paces.length > 1;

/** The explanation pace: a Radix menu (focus, Escape and a portal) with the session's paces only (`paces` from the snapshot, in the player's order); the choice is an explicit decision, so it is sent when it changes. The button comes from the arrangement
    (`trigger`, which takes the current pace's name). The portal is outside the session surface, so it restores `data-theme` and `data-surface`. */
export function PaceMenu({
  pace,
  paces,
  onPace,
  className,
  children,
}: {
  pace: Pace;
  /** The session's paces (`snapshot.paces`): with one pace the menu is not drawn */
  paces: readonly Pace[];
  onPace: (pace: Pace) => void;
  className: string;
  /** The button's content */
  children: (name: string) => ReactNode;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const name = t(`paceOptions.${pace}`);
  if (paces.length < 2) return null;
  return (
    <DropdownMenu.Root dir={directionOf(locale)}>
      <DropdownMenu.Trigger aria-label={t("paceNow", { pace: name })} title={t("pace")} className={className}>
        {children(name)}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <div data-theme="dark" data-surface="session">
          <DropdownMenu.Content
            side="top"
            align="end"
            sideOffset={10}
            collisionPadding={16}
            className="z-50 flex w-64 flex-col rounded-lg border border-line bg-surface-3 p-1.5 text-ink shadow-lift"
          >
            <DropdownMenu.Label className="px-3 pb-1 pt-1.5 text-xs font-semibold text-ink-2">{t("pace")}</DropdownMenu.Label>
            <DropdownMenu.RadioGroup
              value={pace}
              onValueChange={(value) => {
                if (value !== pace) onPace(value as Pace);
              }}
            >
              {paces.map((option) => (
                <DropdownMenu.RadioItem
                  key={option}
                  value={option}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm outline-none data-[highlighted]:bg-surface data-[state=checked]:font-semibold"
                >
                  <span className="flex w-4 shrink-0 justify-center">
                    <DropdownMenu.ItemIndicator>
                      <CheckIcon className="h-4 w-4" />
                    </DropdownMenu.ItemIndicator>
                  </span>
                  {t(`paceOptions.${option}`)}
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
            <p className="px-3 pb-1.5 pt-1 text-xs leading-base text-ink-2">{t("paceHint")}</p>
          </DropdownMenu.Content>
        </div>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-pill border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2";
const PRIMARY = "inline-flex min-h-11 items-center justify-center rounded-pill bg-pressable px-5 font-semibold text-on-pressable";

/** «تعذّر الاتصال» (Connection failed) in place of the bar: «حاول مرة ثانية» (Try again) is the amber one, and «ارجع للمقرر» (Back to the course) */
export function ConnectionFailed({
  actions,
  group,
  className,
  center = false,
}: {
  actions: SessionActions;
  /** The bar's wrapper (`ControlsGroup`) in the shape of the bar it replaces */
  group: string;
  className: string;
  center?: boolean;
}) {
  const t = useTranslations("Session");
  return (
    <ControlsGroup className={group}>
      <div className={className}>
        <p role="alert" className={`min-w-0 flex-1 leading-base text-ink-2 ${center ? "basis-full text-center sm:basis-auto" : ""}`}>
          {t("connectionFailed")}
        </p>
        <button type="button" onClick={actions.retry} className={PRIMARY}>{t("retry")}</button>
        <button type="button" onClick={actions.backToCourse} className={SECONDARY}>{t("backCourse")}</button>
      </div>
    </ControlsGroup>
  );
}

/**
 * «اسأل» (Ask) in every bar: opens the chat panel and puts focus in the input box, or closes it. It is the first-session tour's anchor (`data-tour`) and an anchor focus returns
 * to (`data-tool`). Disabled when the question is not understood (`askable`), and it dims like a disabled one after the cap while still working (the panel says the reason).
 * `className` is its shape in the bar, and `wrap` is its wrapper (the tour anchor).
 */
export function AskButton({
  tools,
  situation,
  ask,
  className,
  icon,
  wrap = "",
}: {
  tools: SessionTools;
  situation: Situation;
  ask: AskSlot | undefined;
  className: string;
  icon: string;
  wrap?: string;
}) {
  const t = useTranslations("Session");
  return (
    <span data-tour="ask" className={`flex ${wrap}`}>
      <button
        type="button"
        data-tool="ask"
        onClick={(event) => tools.onChat(event.currentTarget)}
        aria-pressed={tools.chat}
        disabled={!situation.askable}
        className={`${className} ${situation.askable && ask?.blocked ? "opacity-45" : ""}`}
      >
        <ChatIcon className={icon} />
        {t("ask.open")}
      </button>
    </span>
  );
}

/** The comprehension question's choice buttons. `badges`: the answer panel on mobile, each choice at the line's width with its letter in a box as on the board. */
export function ChoiceButtons({
  lang,
  checkpoint,
  onChoose,
  badges = false,
}: {
  lang: Lang;
  checkpoint: CheckpointView;
  onChoose: (key: string) => void;
  badges?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={checkpoint.question}
      lang={lang}
      dir={directionOf(lang)}
      className={badges ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}
    >
      {checkpoint.choices.map((choice) => (
        <button
          key={choice.key}
          type="button"
          disabled={checkpoint.disabled.includes(choice.key)}
          onClick={() => onChoose(choice.key)}
          className={
            badges
              ? "flex min-h-[3.25rem] w-full items-center gap-3 rounded-[0.875rem] border border-line bg-panel py-1.5 pe-3.5 ps-2 text-start text-[0.9375rem] leading-snug text-ink transition-colors hover:bg-surface disabled:opacity-50"
              : `${SECONDARY} text-start disabled:opacity-50`
          }
        >
          {badges ? (
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.625rem] bg-surface-3 text-sm font-bold">
              {choice.key.toUpperCase()}
            </span>
          ) : null}
          {choice.text}
        </button>
      ))}
    </div>
  );
}

/** The comprehension question's number field (ADR 0005): its label and unit come from the lesson in the Explanation language, and the number is always Latin. */
export function NumberAnswer({
  lang,
  checkpoint,
  onAnswer,
  primary,
}: {
  lang: Lang;
  checkpoint: CheckpointView;
  onAnswer: (value: number, text: string) => void;
  /** «أجب» (Answer) is amber unless «كمّل» (Continue) is in the bar (an open discussion over the question) or there is a spoken question */
  primary: boolean;
}) {
  const t = useTranslations("Session");
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const dir = directionOf(lang);
  const { label, unit } = checkpoint.field ?? { label: "", unit: "" };

  return (
    <form
      noValidate
      className="flex w-full min-w-0 max-w-lg flex-wrap items-center gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const value = parseNumber(text);
        if (value === null) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        onAnswer(value, text);
      }}
    >
      <label lang={lang} dir={dir} className="flex min-w-0 flex-1 items-center gap-2 text-ink">
        <span className="shrink-0">{label}</span>
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(false);
          }}
          inputMode="decimal"
          autoComplete="off"
          dir="ltr"
          aria-invalid={invalid}
          aria-describedby={invalid ? "number-answer-error" : undefined}
          className="h-12 min-w-0 flex-1 rounded-lg border border-line bg-ground px-3 text-ink aria-[invalid=true]:border-error"
        />
        {unit ? <span className="shrink-0 text-ink-2">{unit}</span> : null}
      </label>
      <button type="submit" className={primary ? PRIMARY : SECONDARY}>{t("answer")}</button>
      {invalid ? (
        <p id="number-answer-error" role="alert" className="basis-full text-sm text-ink-2">{t("numberInvalid")}</p>
      ) : null}
    </form>
  );
}

/** What the bar says under its buttons when the core rejected an outline jump */
export function JumpFailed() {
  const t = useTranslations("Session");
  return <p role="alert" className="text-center text-sm leading-base text-ink-2">{t("jumpFailed")}</p>;
}

/** The number field is remounted with every new attempt (the second attempt with an empty field) */
export const numberKey = (checkpoint: CheckpointView) => `number-${checkpoint.attempt}`;

/** Is the number field drawn? (a numeric question with a defined field) */
export const asksNumber = (checkpoint: CheckpointView) => checkpoint.type === "number" && checkpoint.field !== null;

