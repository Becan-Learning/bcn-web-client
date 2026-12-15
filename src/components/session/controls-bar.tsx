"use client";

import { useLayoutEffect, useState, type ReactNode, type Ref } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { Chevron, GaugeIcon, ListIcon, SlidesIcon } from "@/components/becan/icons";
import type { ProgressFeed } from "@/lib/session/screen-snapshot";
import {
  asksNumber,
  ChoiceButtons,
  AskButton,
  ConnectionFailed,
  ControlsGroup,
  JumpFailed,
  NumberAnswer,
  numberKey,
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
import { ProgressLine } from "./stage-frame";
import type { Arrangement } from "./use-session-layout";
import { useReducedMotion } from "./use-reduced-motion";

/* The control bar in every arrangement, from the same model (`useSituation`) and with the same buttons (`session-controls.tsx`):

   - `compact` **the bottom bar**: the progress line on its edge, the status line (the explanation pulse or the question state, and the hint to tap the board), and the situation
     buttons in a line above the five slots when it asks for them («ابدأ» (Start), «كمّل» (Continue), «الدرس التالي» (Next lesson)…), then the slots: the outline, the pace, and «وقّف/شغّل» (Pause/Play)
     a 64px circle in the middle, the slides, and «اسأل» (Ask). Every control is in the bottom third (pattern 10). The **answer panel** replaces it while a comprehension question
     is waiting: the choices as large buttons the width of the line (or the number field), then «تخطَّ السؤال» (Skip the question) and «اسأل» (Ask) outlined.
   - `wide` **the surface** at the stage's width: the progress line on its edge, the explanation status at the start and the situation buttons beside it toward the middle, and «وقّف/شغّل» (Pause/Play)
     a 56px circle in the middle, and at the end the pace (a menu), «السلايدات» (Slides) and «اسأل» (Ask). When the start side cannot fit the situation buttons (a long pair such as
     «الدرس التالي» (Next lesson) and «المقرر» (Course)) they drop to a second line in the middle, and the first line stays in place. The buttons' natural width is measured against what remains
     (`useStacked`), so the breakpoint does not depend on the screen width but on what is actually shown. The situation buttons come and go with motion (`layout` from Motion).
   - `board` **the full-screen board column** beside it (horizontally) or its row under it (vertically when the device is not flipped): the status, the situation buttons,
     «وقّف/شغّل» (Pause/Play), and «اسأل» (Ask) at the column's width. In a comprehension question the answer is a tap on the board itself, so «اسأل» is outlined. */

type ControlsBarProps = ControlsProps & {
  arrangement: Arrangement;
  progress: ProgressFeed;
  /** `compact`: «اضغط على السبورة لتسأل» (Tap the board to ask) when a tap is understood and nothing else is being said */
  stageHint: boolean;
  /** The «اسأل» (Ask) status (`role="status"`) when it is said in the bar: on `compact` and `board` while the chat panel is closed */
  askStatus: ReactNode;
};

/** The surface of the bottom bar and the answer panel on `compact` */
const PANEL = "relative flex shrink-0 flex-col overflow-hidden rounded-t-[1.375rem] bg-surface-2 pb-[max(1rem,env(safe-area-inset-bottom))]";
/** The `wide` surface */
const DOCK = "relative flex shrink-0 flex-col items-stretch gap-3 overflow-hidden rounded-xl border border-line bg-panel py-3 pe-3 ps-5";
/** One slot of the bottom bar */
const SLOT =
  "flex h-14 w-16 max-w-full flex-col items-center justify-center gap-0.5 rounded-[0.75rem] text-[0.6875rem] font-medium leading-tight text-ink transition-colors hover:bg-surface disabled:opacity-45 aria-pressed:bg-surface data-[state=open]:bg-surface";

export function ControlsBar(props: ControlsBarProps) {
  const { arrangement, snapshot, actions, tools, ask, jumpFailed, phase, askStatus } = props;
  const t = useTranslations("Session");
  const reduce = useReducedMotion();
  const situation = useSituation(props);
  /* One pace per session: no pace menu in any arrangement (ADR 0019) */
  const paces = offersPaces(snapshot);
  /* `wide`: do the situation buttons drop to a second line. The elements are in state, not in a `ref`: the capsule mounts anew under a different parent on every drop, and the bar
     leaves `wide` and returns, so what is measured changes and is re-observed */
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [capsule, setCapsule] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<HTMLParagraphElement | null>(null);
  const stacked = useStacked(grid, capsule, status, situation.buttons.map((button) => button.key).join(" "));

  if (snapshot.error) {
    return arrangement === "wide" ? (
      <ConnectionFailed actions={actions} group={DOCK} className="flex max-w-full flex-wrap items-center justify-center gap-2" />
    ) : arrangement === "compact" ? (
      <ConnectionFailed actions={actions} group={`${PANEL} px-4 pt-4`} center className="flex flex-wrap items-center justify-center gap-2" />
    ) : (
      <ConnectionFailed actions={actions} group="flex flex-col items-center justify-center gap-2 text-center" className="flex flex-col items-center gap-2" />
    );
  }

  const { buttons, checkpoint, askable } = situation;
  /* «وقّف/شغّل» (Pause/Play) in the middle, or the Becan face when nothing can be paused */
  const pause = situation.showPause ? (
    <PlayPause speaking={situation.speaking} onToggle={actions.togglePause} />
  ) : (
    <TutorGlyph speaking={situation.speaking} />
  );

  if (arrangement === "compact" && checkpoint) {
    /* The answer panel replaces the bar while a comprehension question is waiting */
    const number = asksNumber(checkpoint);
    return (
      <ControlsGroup className={`${PANEL} gap-2 px-3 pt-3.5`}>
        <div className="flex items-baseline justify-between gap-3 px-1.5">
          <p className="text-[0.8125rem] font-semibold text-ink">{number ? t("yourAnswer") : t("chooseAnswer")}</p>
          {number ? null : <p className="text-xs text-ink-2">{t("orTapBoard")}</p>}
        </div>
        {number ? (
          <NumberAnswer key={numberKey(checkpoint)} lang={props.lang} checkpoint={checkpoint} onAnswer={actions.answerNumber} primary={situation.answerPrimary} />
        ) : (
          <ChoiceButtons lang={props.lang} checkpoint={checkpoint} onChoose={actions.answerChoice} badges />
        )}
        {askable ? <div className="text-center text-xs leading-snug text-ink-2">{askStatus}</div> : null}
        {/* There is room for the full name («تخطَّ السؤال» (Skip the question)), not the short one */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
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

  if (arrangement === "compact") {
    return (
      <ControlsGroup className={`${PANEL} gap-2 px-2.5 pt-2.5`}>
        <ProgressLine feed={props.progress} />
        {/* The status line: the question state, when it is said, replaces the hint */}
        <div className="group/hint flex min-h-6 items-center gap-3 px-2">
          <PhaseStatus phase={phase} />
          <div className="ms-auto flex min-w-0 flex-col items-end gap-1 text-end text-xs leading-snug text-ink-2">
            {askable ? askStatus : null}
            {props.stageHint ? <p className="max-w-full truncate group-has-[[role=status]:not(:empty)]/hint:hidden">{t("stageHintShort")}</p> : null}
          </div>
        </div>

        {buttons.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2 px-1">
            {buttons.map((button) => (
              <SituationPill key={button.key} button={button} />
            ))}
          </div>
        ) : null}

        {/* The slots do not spread apart on a portrait tablet: they sit at a large phone's width in the middle of the bar */}
        <div className={`mx-auto grid w-full items-center justify-items-center ${paces ? "max-w-[28rem] grid-cols-5" : "max-w-[22.4rem] grid-cols-4"}`}>
          <button type="button" aria-haspopup="dialog" onClick={(event) => tools.onOutline?.(event.currentTarget)} disabled={!tools.onOutline} className={SLOT}>
            <ListIcon className="h-[22px] w-[22px]" />
            {t("outline")}
          </button>
          {/* With one pace there is no slot for it: four slots of the same width each, so there is no gap and the others do not get narrower */}
          {paces ? (
            situation.live ? (
              <PaceMenu pace={snapshot.pace} paces={snapshot.paces} onPace={actions.setPace} className={SLOT}>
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
          {pause}
          <button type="button" data-tool="slides" onClick={tools.onSlides} aria-pressed={tools.slides} className={SLOT}>
            <SlidesIcon className="h-[22px] w-[22px]" />
            {t("slides")}
          </button>
          <AskButton
            tools={tools}
            situation={situation}
            ask={ask}
            icon="h-[22px] w-[22px]"
            className={`${SLOT} ${situation.askPrimary ? "rounded-[1rem] bg-pressable text-xs font-bold text-on-pressable hover:bg-pressable/90" : ""}`}
          />
        </div>

        {jumpFailed ? <JumpFailed /> : null}
      </ControlsGroup>
    );
  }

  if (arrangement === "board") {
    /* The column beside the board when horizontal, and the row under it when vertical: the difference is positions, not elements, so it is expressed with the two orientation variants */
    return (
      <ControlsGroup className="flex flex-col gap-3 landscape:h-full landscape:min-h-0 landscape:items-stretch">
        <div className="flex flex-col items-center gap-1 text-center text-xs leading-snug text-ink-2 landscape:items-end landscape:text-end">
          <PhaseStatus phase={phase} />
          {askable ? askStatus : null}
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
          {pause}
          <div className="flex justify-end landscape:w-full">
            <AskButton
              tools={tools}
              situation={situation}
              ask={ask}
              icon="h-5 w-5"
              wrap="landscape:w-full"
              className={`inline-flex h-[3.125rem] items-center justify-center gap-2 rounded-pill px-5 text-[0.9375rem] font-bold transition-colors disabled:opacity-45 landscape:w-full ${
                situation.askPrimary && !checkpoint ? "bg-pressable text-on-pressable hover:bg-pressable/90" : "border border-line text-ink hover:bg-surface"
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
    <ControlsGroup className={DOCK}>
      <ProgressLine feed={props.progress} />
      <CheckpointRow situation={situation} props={props} hint={null} />
      <div ref={setGrid} data-stacked={stacked} className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(auto,1fr)] items-center gap-x-3 gap-y-3">
        {/* The start: the status, then the situation buttons stuck to the middle */}
        <div className="col-start-1 row-start-1 flex min-w-0 items-center justify-between gap-3">
          <PhaseStatus ref={setStatus} phase={phase} sub={checkpoint && !asksNumber(checkpoint) ? t("tapAnswer") : null} />
          {buttons.length > 0 && !stacked ? situationButtons : null}
        </div>

        <div className="col-start-2 row-start-1 flex items-center justify-center">
          {pause}
        </div>

        {/* The end: the permanent ones — the pace, then the slides, then «اسأل» (Ask) farthest from the middle */}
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
          <button
            type="button"
            data-tool="slides"
            onClick={tools.onSlides}
            aria-label={t("slides")}
            title={t("slides")}
            aria-pressed={tools.slides}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill border border-line text-ink transition-colors hover:bg-surface aria-pressed:bg-surface"
          >
            <SlidesIcon className="h-5 w-5" />
          </button>
          <AskButton
            tools={tools}
            situation={situation}
            ask={ask}
            icon="h-5 w-5"
            className={`inline-flex h-12 shrink-0 items-center gap-2 rounded-pill pe-4 ps-3.5 text-[0.9375rem] font-semibold transition-colors disabled:opacity-45 ${
              situation.askPrimary
                ? "bg-pressable text-on-pressable hover:bg-pressable/90"
                : tools.chat
                  ? "border border-line bg-surface text-ink"
                  : "border border-line text-ink hover:bg-surface"
            }`}
          />
        </div>

        {buttons.length > 0 && stacked ? situationButtons : null}
      </div>

      {jumpFailed ? <JumpFailed /> : null}
    </ControlsGroup>
  );
}

/** What sits above the buttons row in a comprehension question (`wide` and `board`): the number field, or the choice buttons for someone without a pointer (visually hidden, and shown when
    one of them takes focus, so we do not repeat for everyone what they see on the stage) */
function CheckpointRow({ situation, props, hint }: { situation: Situation; props: ControlsProps; hint: ReactNode }) {
  const { checkpoint } = situation;
  if (!checkpoint) return null;
  return (
    <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
      {asksNumber(checkpoint) ? (
        <NumberAnswer key={numberKey(checkpoint)} lang={props.lang} checkpoint={checkpoint} onAnswer={props.actions.answerNumber} primary={situation.answerPrimary} />
      ) : (
        <>
          {hint}
          <div className="sr-only focus-within:not-sr-only focus-within:basis-full">
            <ChoiceButtons lang={props.lang} checkpoint={checkpoint} onChoose={props.actions.answerChoice} />
          </div>
        </>
      )}
    </div>
  );
}

/** `wide`: do the situation buttons drop to a second line? When their natural width (the sum of their widths and gaps) exceeds what remains on the start side after
    the status. Everything that enters the measurement is unaffected by the drop itself (the buttons' natural widths, the start side's width, and the status width), so the decision is a function of
    the measurements alone: the observer is told the same measurements again, so it comes out with the same answer and there is no flicker. One observer measures whenever the bar's size, the
    capsule's, or a button's in it changes, and the elements are re-observed whenever any of them changes (they are state, not a `ref`: the capsule is moved to another parent by the drop, so it mounts
    anew, and the bar enters `wide` after `compact` or after the disconnection bar) or the buttons change (`buttons`, their keys). A detached element reads
    as zero width, so it is not observed. Outside `wide` no bar is measured, so nothing happens. */
function useStacked(
  grid: HTMLDivElement | null,
  capsule: HTMLDivElement | null,
  beside: HTMLElement | null,
  buttons: string,
): boolean {
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const side = beside?.parentElement;
    if (!grid || !capsule || !beside || !side) return;
    const measure = () => {
      const px = (value: string) => parseFloat(value) || 0;
      const kids = [...capsule.children] as HTMLElement[];
      const natural = kids.reduce((width, kid) => width + kid.offsetWidth, 0) + px(getComputedStyle(capsule).columnGap) * Math.max(0, kids.length - 1);
      setStacked(natural > side.clientWidth - beside.scrollWidth - px(getComputedStyle(side).columnGap));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    for (const element of [grid, capsule, beside, ...capsule.children]) observer.observe(element);
    return () => observer.disconnect();
  }, [grid, capsule, beside, buttons]);
  return stacked;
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
