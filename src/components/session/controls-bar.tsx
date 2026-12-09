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

/* شريط التحكّم في كل ترتيب، من النموذج نفسه (`useSituation`) وبالأزرار نفسها (`session-controls.tsx`):

   - `compact` **الشريط السفلي**: خطّ التقدّم على حافته، وسطر الحالة (نبضة الشرح أو حالة السؤال، وتلميح النقر على السبورة)، وأزرار
     الموقف في سطر فوق الخانات الخمس حين يطلبها («ابدأ»، «كمّل»، «الدرس التالي»…)، ثم الخانات: الفهرس، والوتيرة، و«وقّف/شغّل»
     دائرة 64px في المنتصف، والسلايدات، و«اسأل». كل تحكّم في الثلث السفلي (النمط ١٠). **لوح الإجابة** يحلّ محلّه ما دام سؤال الفهم
     ينتظر: الاختيارات أزرارًا كبيرة بعرض السطر (أو حقل الرقم)، ثم «تخطَّ السؤال» و«اسأل» محدّدَي الإطار.
   - `wide` **السطح** بعرض المسرح: خطّ التقدّم على حافته، وحالة الشرح في البداية وأزرار الموقف بجانبها نحو المنتصف، و«وقّف/شغّل»
     دائرة 56px في المنتصف، وفي النهاية الوتيرة (قائمة) و«السلايدات» و«اسأل». حين لا يتّسع جانب البداية لأزرار الموقف (زوج طويل مثل
     «الدرس التالي» و«المقرر») تنزل إلى سطر ثانٍ في الوسط، ويبقى السطر الأول في مكانه. يُقاس عرض الأزرار الطبيعي مقابل ما يبقى
     (`useStacked`) فلا تعتمد النقطة على عرض الشاشة بل على ما يُعرض فعلًا. أزرار الموقف تأتي وتذهب بحركة (`layout` من Motion).
   - `board` **عمود السبورة بملء الشاشة** بجانبها (أفقيًا) أو صفّها تحتها (رأسيًا حين لا يُقلب الجهاز): الحالة، وأزرار الموقف،
     و«وقّف/شغّل»، و«اسأل» بعرض العمود. في سؤال الفهم الإجابة نقرٌ على السبورة نفسها، فـ«اسأل» محدّد الإطار. */

type ControlsBarProps = ControlsProps & {
  arrangement: Arrangement;
  progress: ProgressFeed;
  /** `compact`: «اضغط على السبورة لتسأل» حين يُفهم النقر ولا شيء آخر يُقال */
  stageHint: boolean;
  /** حالة «اسأل» (`role="status"`) حين تُقال في الشريط: على `compact` و`board` ما دام لوح المحادثة مغلقًا */
  askStatus: ReactNode;
};

/** سطح الشريط السفلي ولوح الإجابة على `compact` */
const PANEL = "relative flex shrink-0 flex-col overflow-hidden rounded-t-[1.375rem] bg-surface-2 pb-[max(1rem,env(safe-area-inset-bottom))]";
/** سطح `wide` */
const DOCK = "relative flex shrink-0 flex-col items-stretch gap-3 overflow-hidden rounded-xl border border-line bg-panel py-3 pe-3 ps-5";
/** خانة من خانات الشريط السفلي */
const SLOT =
  "flex h-14 w-16 max-w-full flex-col items-center justify-center gap-0.5 rounded-[0.75rem] text-[0.6875rem] font-medium leading-tight text-ink transition-colors hover:bg-surface disabled:opacity-45 aria-pressed:bg-surface data-[state=open]:bg-surface";

export function ControlsBar(props: ControlsBarProps) {
  const { arrangement, snapshot, actions, tools, ask, jumpFailed, phase, askStatus } = props;
  const t = useTranslations("Session");
  const reduce = useReducedMotion();
  const situation = useSituation(props);
  /* وتيرة واحدة في الحصة: لا قائمة وتيرة في أي ترتيب (ADR 0019) */
  const paces = offersPaces(snapshot);
  /* `wide`: هل تنزل أزرار الموقف إلى سطر ثانٍ. العناصر في حالة لا في `ref`: الكبسولة تُركَّب من جديد في أبٍ آخر مع كل نزول، والشريط
     يخرج من `wide` ويعود، فيتبدّل ما يُقاس ويُعاد رصده */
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
  /* «وقّف/شغّل» في المنتصف، أو وجه بيكان حين لا شيء يُوقَف */
  const pause = situation.showPause ? (
    <PlayPause speaking={situation.speaking} onToggle={actions.togglePause} />
  ) : (
    <TutorGlyph speaking={situation.speaking} />
  );

  if (arrangement === "compact" && checkpoint) {
    /* لوح الإجابة مكان الشريط ما دام سؤال الفهم ينتظر */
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
        {/* المكان يتّسع للاسم الكامل («تخطَّ السؤال») لا للقصير */}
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
        {/* سطر الحالة: حالة السؤال حين تُقال تحلّ محلّ التلميح */}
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

        {/* الخانات لا تتباعد على التابلت الرأسي: بعرض جوال كبير في وسط الشريط */}
        <div className={`mx-auto grid w-full items-center justify-items-center ${paces ? "max-w-[28rem] grid-cols-5" : "max-w-[22.4rem] grid-cols-4"}`}>
          <button type="button" aria-haspopup="dialog" onClick={(event) => tools.onOutline?.(event.currentTarget)} disabled={!tools.onOutline} className={SLOT}>
            <ListIcon className="h-[22px] w-[22px]" />
            {t("outline")}
          </button>
          {/* بوتيرة واحدة لا خانة لها: أربع خانات بالعرض نفسه لكلٍّ فلا فراغ ولا تضيق الأخريات */}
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
    /* العمود بجانب السبورة أفقيًا، والصفّ تحتها رأسيًا: الفرق مواضع لا عناصر، فيُقال بمتغيّرَي الاتجاه */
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
        {/* البداية: الحالة، ثم أزرار الموقف ملتصقة بالمنتصف */}
        <div className="col-start-1 row-start-1 flex min-w-0 items-center justify-between gap-3">
          <PhaseStatus ref={setStatus} phase={phase} sub={checkpoint && !asksNumber(checkpoint) ? t("tapAnswer") : null} />
          {buttons.length > 0 && !stacked ? situationButtons : null}
        </div>

        <div className="col-start-2 row-start-1 flex items-center justify-center">
          {pause}
        </div>

        {/* النهاية: الدائم — الوتيرة ثم السلايدات ثم «اسأل» الأبعد عن المنتصف */}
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

/** ما فوق صفّ الأزرار في سؤال الفهم (`wide` و`board`): حقل الرقم، أو أزرار الاختيار لمن لا يملك مؤشرًا (مخفية بصريًا وتظهر حين
    يأخذ أحدها التركيز، فلا تكرّر للجميع ما يرونه على المسرح) */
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

/** `wide`: هل تنزل أزرار الموقف إلى سطر ثانٍ؟ حين يزيد عرضها الطبيعي (مجموع عروضها وفجواتها) عمّا يبقى في جانب البداية بعد
    الحالة. كل ما يدخل القياس لا يتأثر بالنزول نفسه (عروض الأزرار الطبيعية، وعرض جانب البداية، وعرض الحالة) فالقرار دالّة في
    المقاسات وحدها: يُبلَّغ المراقب ثانيةً بالمقاسات نفسها فيخرج بالجواب نفسه ولا تذبذب. مراقب واحد يقيس كلما تغيّر مقاس الشريط أو
    الكبسولة أو زرّ فيها، ويُعاد رصد العناصر كلما تبدّل أيٌّ منها (وهي حالة لا `ref`: الكبسولة تُنقل إلى أب آخر بالنزول فتُركَّب
    من جديد، ويدخل الشريط `wide` بعد `compact` أو بعد شريط الانقطاع) أو تبدّلت الأزرار (`buttons`، مفاتيحها). عنصر مفصول يُقرأ
    عرضه صفرًا فلا يُرصَد. في غير `wide` لا شريط يُقاس فلا شيء. */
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

/** عنصر في أزرار الموقف بحركة موضعه (أو مقاسه للكبسولة نفسها) حين يتغيّر ما حوله؛ بلا حركة حين يطلب النظام تقليلها */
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
