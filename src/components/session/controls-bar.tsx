"use client";

import { useState, type ReactNode, type Ref } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { Chevron, GaugeIcon, ListIcon } from "@/components/becan/icons";
import type { ProgressFeed } from "@/lib/session/screen-snapshot";
import {
  AskButton,
  ConnectionFailed,
  ControlsGroup,
  JumpFailed,
  offersPaces,
  PaceMenu,
  PhaseStatus,
  PlayPause,
  SituationPill,
  TutorGlyph,
  useSituation,
  type ControlsProps,
  type Situation,
} from "./session-controls";
import { asksNumber, ChoiceButtons, NumberAnswer, numberKey } from "./checkpoint-inputs";
import { ProgressLine } from "./stage-frame";
import type { Arrangement } from "./use-session-layout";
import { useReducedMotion } from "./use-reduced-motion";
import { useStacked } from "./use-stacked";

/* The control bar in every arrangement, from the same model (`useSituation`) and with the same buttons (`session-controls.tsx`):

   - on an upright phone (`phone`, `short-phone`) **the bottom bar**: the progress line on its edge, the situation buttons in a line above the slots when it asks for them («ابدأ» (Start), «كمّل»
     (Continue), «الدرس التالي» (Next lesson)…), then the slots: the outline, the pace (when there is more than one), «وقّف/شغّل» (Pause/Play) and «اسأل» (Ask). Every control is in the bottom third
     (pattern 10). The explanation status is for the screen reader alone here: the slide marked «الآن» (Now) and the pause button say it to the eye. The **answer panel** replaces the bar while a
     comprehension question is waiting: the choices as large buttons the width of the line (or the number field), then «تخطَّ السؤال» (Skip the question) and «اسأل» (Ask) outlined.
   - on `wide` and `tablet` **the dock** under the Stage: the progress line on its edge, at the start the outline (`tablet` only: `wide` has its column), the explanation status and the situation buttons beside it toward the middle, «وقّف/شغّل»
     (Pause/Play) in the middle, and at the end the pace (a menu) and «اسأل» (Ask). When the start side cannot fit the situation buttons (a long
     pair such as «الدرس التالي» (Next lesson) and «المقرر» (Course)) they drop to a second line in the middle, and the first line stays in place. The buttons' natural width is measured against
     what remains (`useStacked`), so it does not depend on the screen width but on what is actually shown. The situation buttons come and go with motion (`layout` from Motion).
   - on `phone-landscape` and on the full-screen `board` **the column** beside the Stage (and on a `board` held upright, the row under it): the status, the situation buttons, then «وقّف/شغّل»
     (Pause/Play) and «اسأل» (Ask) at its bottom; a phone on its side has the outline and the pace, each with its label under its icon, above those two. In a comprehension question the answer is a tap on the board itself, so «اسأل»
     is outlined.

   The state of a question («اسأل» (Ask)) is said in the chat panel, not here. */

type ControlsBarProps = ControlsProps & {
  arrangement: Arrangement;
  progress: ProgressFeed;
};

/** The surface of the bottom bar and the answer panel on an upright phone. It shrinks to the room under the Stage, so a long answer panel scrolls and never covers it */
const PANEL = "relative flex min-h-0 flex-col overflow-hidden rounded-t-[1.375rem] bg-surface-2";
/** The dock on `wide` and `tablet` */
const DOCK = "relative flex shrink-0 flex-col items-stretch gap-1.5 overflow-hidden rounded-xl border border-line bg-panel py-1.5 pe-2";
/** An icon over its label: a slot of the bottom bar, and the outline (and the pace) in the column of a phone on its side and in the tablet's dock. Its height comes from where it is */
const SLOT =
  "flex w-full max-w-[5.5rem] flex-col items-center justify-center gap-0.5 rounded-[0.875rem] text-[0.6875rem] font-medium leading-tight text-ink transition-colors hover:bg-surface disabled:opacity-45 data-[state=open]:bg-surface";
const ASK_AMBER = "bg-pressable text-on-pressable hover:bg-pressable/90";

export function ControlsBar(props: ControlsBarProps) {
  const { arrangement, snapshot, actions, tools, ask, jumpFailed, phase } = props;
  const t = useTranslations("Session");
  const reduce = useReducedMotion();
  const situation = useSituation(props);
  /* One pace per session: no pace menu in any arrangement (ADR 0019) */
  const paces = offersPaces(snapshot);
  /* The dock: do the situation buttons drop to a second line. The elements are in state, not in a `ref`: the capsule mounts anew under a different parent on every drop, and the bar
     leaves the dock and returns, so what is measured changes and is re-observed */
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [capsule, setCapsule] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<HTMLParagraphElement | null>(null);
  const stacked = useStacked(grid, capsule, status, situation.buttons.map((button) => button.key).join(" "));
  const dock = arrangement === "wide" || arrangement === "tablet";
  const bottom = arrangement === "phone" || arrangement === "short-phone";

  if (snapshot.error) {
    return dock ? (
      <ConnectionFailed actions={actions} group={`${DOCK} ps-4`} className="flex max-w-full flex-wrap items-center justify-center gap-2" />
    ) : bottom ? (
      <ConnectionFailed actions={actions} group={`${PANEL} px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4`} center className="flex flex-wrap items-center justify-center gap-2" />
    ) : (
      <ConnectionFailed actions={actions} group="flex min-h-0 flex-col items-center gap-2 overflow-y-auto text-center text-sm" className="my-auto flex flex-col items-center gap-2" />
    );
  }

  const { buttons, checkpoint } = situation;
  /* «وقّف/شغّل» (Pause/Play), or the Becan face when nothing can be paused */
  const pause = (size: string) =>
    situation.showPause ? (
      <PlayPause speaking={situation.speaking} onToggle={actions.togglePause} className={size} />
    ) : (
      <TutorGlyph speaking={situation.speaking} className={size} />
    );
  const outline = (className: string, label: ReactNode) => (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={t("outline")}
      title={t("outline")}
      onClick={(event) => tools.onOutline?.(event.currentTarget)}
      disabled={!tools.onOutline}
      className={className}
    >
      <ListIcon className="h-[22px] w-[22px] shrink-0" />
      {label}
    </button>
  );

  if (bottom && checkpoint) {
    /* The answer panel replaces the bar while a comprehension question is waiting */
    const number = asksNumber(checkpoint);
    return (
      <ControlsGroup className={`${PANEL} px-3 ${arrangement === "short-phone" ? "gap-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-2.5" : "gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3.5"}`}>
        <div className="flex shrink-0 items-baseline justify-between gap-3 px-1.5">
          <p className="text-[0.8125rem] font-semibold text-ink">{number ? t("yourAnswer") : t("chooseAnswer")}</p>
          {number ? null : <p className="text-xs text-ink-2">{t("orTapBoard")}</p>}
        </div>
        {/* More choices than the page has room for scroll here (on a short phone the sizes leave part of the third one showing, so the student sees there are more): «تخطَّ السؤال» (Skip the question) and «اسأل» (Ask) stay under them */}
        <div className="min-h-0 overflow-y-auto">
          {number ? (
            <NumberAnswer key={numberKey(checkpoint)} lang={props.lang} checkpoint={checkpoint} onAnswer={actions.answerNumber} primary={situation.answerPrimary} />
          ) : (
            <ChoiceButtons lang={props.lang} checkpoint={checkpoint} onChoose={actions.answerChoice} badges />
          )}
        </div>
        {/* There is room for the full name («تخطَّ السؤال» (Skip the question)), not the short one */}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2">
          {buttons.map((button) => (
            <SituationPill key={button.key} button={{ ...button, text: button.label }} />
          ))}
          <AskButton
            tools={tools}
            situation={situation}
            ask={ask}
            icon="h-[18px] w-[18px]"
            className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-line pe-5 ps-4 text-[0.9375rem] font-semibold text-ink transition-colors hover:bg-surface disabled:opacity-45"
          />
        </div>
        {jumpFailed ? <JumpFailed /> : null}
      </ControlsGroup>
    );
  }

  if (bottom) {
    /* 68px on a phone and 56px on a short one, and the page's bottom inset where it is more than the bar's own margin */
    const short = arrangement === "short-phone";
    const slot = `${SLOT} ${short ? "h-12" : "h-14"}`;
    return (
      <ControlsGroup className={`${PANEL} gap-1.5 px-2.5 ${short ? "pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1" : "pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5"}`}>
        <ProgressLine feed={props.progress} />
        <div className="sr-only">
          <PhaseStatus phase={phase} />
        </div>

        {buttons.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2 px-1 pt-1">
            {buttons.map((button) => (
              <SituationPill key={button.key} button={button} />
            ))}
          </div>
        ) : null}

        {/* With one pace there is no slot for it: three slots of the same width each */}
        <div className={`mx-auto grid w-full items-center justify-items-center gap-1 ${paces ? "max-w-[26rem] grid-cols-4" : "max-w-[20rem] grid-cols-3"}`}>
          {outline(slot, t("outline"))}
          {paces ? (
            situation.live ? (
              <PaceMenu pace={snapshot.pace} paces={snapshot.paces} onPace={actions.setPace} className={slot}>
                {(name) => (
                  <>
                    <GaugeIcon className="h-[22px] w-[22px]" />
                    <span className="max-w-full truncate">{name}</span>
                  </>
                )}
              </PaceMenu>
            ) : (
              <span aria-hidden="true" />
            )
          ) : null}
          {pause(short ? "h-12 w-12" : "h-[3.25rem] w-[3.25rem]")}
          <AskButton
            tools={tools}
            situation={situation}
            ask={ask}
            icon="h-[22px] w-[22px]"
            wrap="w-full justify-center"
            className={`${slot} ${situation.askPrimary ? `${ASK_AMBER} text-xs font-bold` : ""}`}
          />
        </div>

        {jumpFailed ? <JumpFailed /> : null}
      </ControlsGroup>
    );
  }

  if (arrangement === "phone-landscape") {
    const slot = `${SLOT} h-12 min-w-0 flex-1`;
    return (
      <ControlsGroup className="flex h-full min-h-0 flex-col gap-2">
        <div className="flex min-h-6 shrink-0 justify-end">
          <PhaseStatus phase={phase} />
        </div>
        {/* What the moment asks for, in what is left between the status and the permanent buttons: it scrolls if it is more than that */}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          <CheckpointRow situation={situation} props={props} hint={<p className="text-sm leading-base text-ink-2">{t("tapAnswer")}</p>} />
          {buttons.map((button) => (
            <SituationPill key={button.key} button={button} />
          ))}
          {jumpFailed ? <JumpFailed /> : null}
        </div>
        <div className="flex shrink-0 items-center justify-center gap-2">
          {outline(slot, t("outline"))}
          {situation.live && paces ? (
            <PaceMenu pace={snapshot.pace} paces={snapshot.paces} onPace={actions.setPace} className={slot}>
              {(name) => (
                <>
                  <GaugeIcon className="h-[22px] w-[22px] shrink-0" />
                  <span className="max-w-full truncate">{name}</span>
                </>
              )}
            </PaceMenu>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {pause("h-[3.25rem] w-[3.25rem]")}
          <AskButton
            tools={tools}
            situation={situation}
            ask={ask}
            icon="h-5 w-5 shrink-0"
            wrap="min-w-0 flex-1"
            className={`inline-flex h-[3.25rem] w-full items-center justify-center gap-1.5 rounded-[1rem] px-2 text-[0.9375rem] font-bold transition-colors disabled:opacity-45 ${
              situation.askPrimary ? ASK_AMBER : "border border-line text-ink hover:bg-surface"
            }`}
          />
        </div>
      </ControlsGroup>
    );
  }

  if (arrangement === "board") {
    /* The column beside the board when horizontal, and the row under it when vertical: the difference is positions, not elements, so it is expressed with the two orientation variants */
    return (
      <ControlsGroup className="flex flex-col gap-3 landscape:h-full landscape:min-h-0 landscape:items-stretch">
        <div className="flex flex-col items-center gap-1 text-center text-xs leading-snug text-ink-2 landscape:items-end landscape:text-end">
          <PhaseStatus phase={phase} />
        </div>
        <CheckpointRow situation={situation} props={props} hint={<p className="text-center text-sm leading-base text-ink-2">{t("tapAnswer")}</p>} />
        {buttons.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2 landscape:flex-col landscape:items-stretch">
            {buttons.map((button) => (
              <SituationPill key={button.key} button={button} />
            ))}
          </div>
        ) : null}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 landscape:mt-auto landscape:flex landscape:flex-col landscape:gap-3.5">
          <span aria-hidden="true" className="landscape:hidden" />
          {pause("h-16 w-16")}
          <div className="flex justify-end landscape:w-full">
            <AskButton
              tools={tools}
              situation={situation}
              ask={ask}
              icon="h-5 w-5"
              wrap="landscape:w-full"
              className={`inline-flex h-[3.125rem] items-center justify-center gap-2 rounded-pill px-5 text-[0.9375rem] font-bold transition-colors disabled:opacity-45 landscape:w-full ${
                situation.askPrimary && !checkpoint ? ASK_AMBER : "border border-line text-ink hover:bg-surface"
              }`}
            />
          </div>
        </div>
        {jumpFailed ? <JumpFailed /> : null}
      </ControlsGroup>
    );
  }

  const situationButtons = (
    <Lay reduce={reduce} ref={setCapsule} className={stacked ? "col-span-3 row-start-2 flex flex-wrap items-center justify-center gap-2" : "flex shrink-0 items-center gap-2"}>
      {buttons.map((button) => (
        <Lay key={button.key} reduce={reduce} className="flex items-center">
          <SituationPill button={button} />
        </Lay>
      ))}
    </Lay>
  );
  return (
    <ControlsGroup className={`${DOCK} ${arrangement === "tablet" ? "ps-2" : "ps-4"}`}>
      <ProgressLine feed={props.progress} />
      <CheckpointRow situation={situation} props={props} hint={null} />
      <div ref={setGrid} data-stacked={stacked} className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(auto,1fr)] items-center gap-x-3 gap-y-1.5">
        {/* The start: the outline where there is no column for it, the status, then the situation buttons stuck to the middle. The last two have their own box, the room `useStacked` measures */}
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2">
          {arrangement === "tablet" ? outline(`${SLOT} h-12 min-w-12 shrink-0 basis-12`, t("outline")) : null}
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <PhaseStatus ref={setStatus} phase={phase} sub={checkpoint && !asksNumber(checkpoint) ? t("tapAnswer") : null} />
            {buttons.length > 0 && !stacked ? situationButtons : null}
          </div>
        </div>

        <div className="col-start-2 row-start-1 flex items-center justify-center">
          {pause("h-12 w-12")}
        </div>

        {/* The end: the permanent ones — the pace, then «اسأل» (Ask) farthest from the middle */}
        <div className="col-start-3 row-start-1 flex items-center justify-end gap-1.5">
          {situation.live && paces ? (
            <PaceMenu
              pace={snapshot.pace}
              paces={snapshot.paces}
              onPace={actions.setPace}
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-pill border border-line pe-2 ps-3 text-sm text-ink transition-colors hover:bg-surface data-[state=open]:bg-surface"
            >
              {(name) => (
                <>
                  {name}
                  <Chevron className="h-4 w-4 text-ink-2" />
                </>
              )}
            </PaceMenu>
          ) : null}
          <AskButton
            tools={tools}
            situation={situation}
            ask={ask}
            icon="h-5 w-5"
            className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-pill pe-4 ps-3.5 text-[0.9375rem] font-semibold transition-colors disabled:opacity-45 ${
              situation.askPrimary ? ASK_AMBER : tools.chat ? "border border-line bg-surface text-ink" : "border border-line text-ink hover:bg-surface"
            }`}
          />
        </div>

        {buttons.length > 0 && stacked ? situationButtons : null}
      </div>

      {jumpFailed ? <JumpFailed /> : null}
    </ControlsGroup>
  );
}

/** What sits above the buttons row in a comprehension question (the dock and the column): the number field, or the choice buttons for someone without a pointer (visually hidden, and shown when
    one of them takes focus, so we do not repeat for everyone what they see on the stage) */
function CheckpointRow({ situation, props, hint }: { situation: Situation; props: ControlsProps; hint: ReactNode }) {
  const { checkpoint } = situation;
  if (!checkpoint) return null;
  if (asksNumber(checkpoint)) {
    return (
      <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
        <NumberAnswer key={numberKey(checkpoint)} lang={props.lang} checkpoint={checkpoint} onAnswer={props.actions.answerNumber} primary={situation.answerPrimary} />
      </div>
    );
  }
  /* The hidden choices are out of the flow: with no hint the dock keeps its height, and the Stage its size */
  return (
    <>
      {hint}
      <div className="sr-only focus-within:not-sr-only">
        <ChoiceButtons lang={props.lang} checkpoint={checkpoint} onChoose={props.actions.answerChoice} />
      </div>
    </>
  );
}

/** An item in the situation buttons, with motion for its position (or its size, for the capsule itself) when its surroundings change; no motion when the system asks to reduce it */
function Lay({
  reduce,
  ref,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"> & {
  reduce: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  if (reduce) return <div ref={ref} {...props}>{children}</div>;
  return (
    <motion.div ref={ref} layout="position" transition={{ duration: 0.2, ease: "easeOut" }} {...props}>
      {children}
    </motion.div>
  );
}
