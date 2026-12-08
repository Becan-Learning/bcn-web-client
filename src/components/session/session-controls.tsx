"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { parseNumber, type CheckpointView, type Lang, type Pace, type SessionSnapshot } from "@becan/player";
import { BecanGlyph } from "@/components/becan/becan-face";
import { ChatIcon, CheckIcon, PauseIcon, PlayIcon } from "@/components/becan/icons";
import { isPausable, isSpeaking, offersContinue } from "@/lib/session/screen-snapshot";
import { canRestartAtNewPace, PACES } from "./session-outline";
import type { Phase } from "./top-bar";

/* أزرار الحصة: ما يُعرض مشتقّ من لقطة الجلسة وحدها (`useSituation`)، و`ControlsBar` (`controls-bar.tsx`) يرتّبه في كل ترتيب.
   هنا النموذج والأزرار نفسها.

   التحية تنتظر البدء أو المتابعة، ونهاية الدرس تنتظر المتابعة، وسؤال الفهم ينتظر نقرة على المسرح أو رقمًا في الحقل، ونهاية الفصل
   تعيد إلى المقرر. أزرار الموقف بتسمية قصيرة ظاهرة (`Session.short.*`) واسمها الكامل في `aria-label` و`title`. الأزرار العابرة
   («ارجع لمكانك»، «أعد الموضوع») قبل الثابتة، وإن زالت وهي على التركيز انتقل التركيز إلى «وقّف» أو «اسأل».

   زرّ كهرماني واحد في كل لحظة (النمط ٨): ما يتقدّم به الطالب الآن («ابدأ»، «كمّل»، «الدرس التالي»…)؛ وحين لا يطلب الموقف
   شيئًا يصير «اسأل» هو الكهرماني. وأثناء السؤال المنطوق «أرسل سؤالك» في لوح المحادثة هو الكهرماني الوحيد فيهبط ما في الشريط
   إلى محدّد الإطار. */

export type SessionActions = {
  start: () => void;
  continue: () => void;
  startOver: () => void;
  togglePause: () => void;
  skip: () => void;
  answerChoice: (key: string) => void;
  answerNumber: (value: number, text: string) => void;
  /** يعيد إنشاء الجلسة في مكانها بعد فشل في النواة (بلا `POST /sessions` جديد) */
  retry: () => void;
  backToCourse: () => void;
  /** قفزة إلى بداية درس (بمقدّمته) أو موضوع (بلا مقدّمة) */
  jump: (to: { lesson: string; topic?: string }) => Promise<boolean>;
  /** «ارجع لمكانك»: يُعرض بعد قفزة وتسحبه النواة بعد عشر ثوانٍ */
  back: () => void;
  /** وتيرة الجلسة من الموضوع التالي */
  setPace: (pace: Pace) => void;
  restartTopic: () => void;
};

/** أدوات الشريط: لوح المحادثة («اسأل») والسلايدات والفهرس. `opener` يستعيد التركيز عند الإغلاق. */
export type SessionTools = {
  /** لوح المحادثة مفتوح */
  chat: boolean;
  onChat: (opener: HTMLElement) => void;
  slides: boolean;
  onSlides: () => void;
  /** يفتح الفهرس (زرّه على الجوال، و«اختر درسًا» في نهاية الفصل)؛ بلا فهرس لا زرّ */
  onOutline?: (opener: HTMLElement) => void;
};

/** «اسأل» في الشريط (W4، W6): ما يلزم الزرّ من حالة السؤال، وسطر حالته. الكتابة والصوت داخل اللوح لا هنا. */
type AskSlot = {
  /** لا إجابات حيّة (W8): الزرّ يبهت، ويبقى يفتح اللوح ليُرى السبب والمحادثة */
  blocked: boolean;
  /** سؤال منطوق في التجهيز أو الإصغاء: «أرسل سؤالك» في اللوح هو الكهرماني الوحيد، فما في الشريط محدّد الإطار */
  recording: boolean;
  /** منطقة الحالة (`role="status"`) وزرّ «اضغط لتسمع الإجابة» */
  status: ReactNode;
};

/** ما تأخذه أشرطة الحصة كلها */
export type ControlsProps = {
  snapshot: SessionSnapshot;
  /** لغة الشرح — أزرار الاختيار وحقل الرقم محتوى بلغتها لا بلغة الواجهة */
  lang: Lang;
  actions: SessionActions;
  tools: SessionTools;
  ask?: AskSlot;
  /** حالة الشرح («يشرح الآن»، «متوقّف»…) */
  phase: Phase;
  /** قفزة من الفهرس رفضتها النواة والموضع لم يتغيّر */
  jumpFailed: boolean;
  /** «كمّل» النقاش في لوح المحادثة المفتوح لا في الشريط، فلا يتكرّر الكهرماني */
  continueInChat?: boolean;
};

type Tone = "main" | "secondary";

/** زرّ يطلبه الموقف الآن */
type SituationButton = {
  key: string;
  tone: Tone;
  /** الاسم الكامل: `aria-label` و`title` */
  label: string;
  /** التسمية القصيرة الظاهرة */
  text: string;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
  /** يظهر ويزول بحالة الجلسة: إن زال وهو على التركيز انتقل التركيز إلى زرّ ثابت */
  transient?: boolean;
};

/** ما يُعرض في الشريط الآن، مشتقًّا من اللقطة */
export type Situation = {
  /** أزرار الموقف: العابرة أولًا ثم الثابتة، والكهرماني آخرها */
  buttons: SituationButton[];
  /** سؤال الفهم ينتظر الإجابة */
  checkpoint: CheckpointView | null;
  /** «أجب» في حقل الرقم كهرماني: لا «كمّل» فوقه ولا سؤال منطوق */
  answerPrimary: boolean;
  /** الحصة جارية: بعد نهايتها (وقت أو خمول) ترفض النواة كل أمر */
  live: boolean;
  askable: boolean;
  /** «اسأل» هو الكهرماني: لا فعل للموقف، ولا سؤال منطوق، واللوح مغلق */
  askPrimary: boolean;
  /** صوتٌ يُوقَف الآن ولا نقاش مفتوح: زرّ «وقّف/شغّل»، وإلا وجه بيكان */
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
  /* نقاش مفتوح (ADR 0009): الشرح موقوف ولا يستأنف إلا بـ«كمّل». في الموضوع والمقدّمة وسؤال الفهم يقدّم الشريط «كمّل» بدل «شغّل»؛
     وفي التحية ونهايتي الدرس والفصل لزرّها الأساسي معناه (يُنهي النقاش ثم يفعل ما يفعله) */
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
  /* التحية: لا استئناف فـ«ابدأ»؛ استئناف فـ«كمّل» أو إعادة الدرس؛ وفصل مُنهى «اختر درسًا» من الفهرس أو إعادة الدرس */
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
      label: snapshot.next ? t("nextLesson", { lesson: snapshot.next.title[lang] }) : t("continue"),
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

/* ————— الأجزاء المشتركة ————— */

/** غلاف كل شريط: مجموعة باسمها، ومرساة جولة أول حصة حين لا زرّ «وقّف» */
export function ControlsGroup({ className, children }: { className: string; children: ReactNode }) {
  const t = useTranslations("Session");
  return (
    <div role="group" aria-label={t("controls")} data-tour="controls" data-controls="" className={className}>
      {children}
    </div>
  );
}

/** زرّ عابر زال وهو على التركيز: إلى زرّ ثابت في الشريط نفسه («وقّف»، ثم «اسأل»، ثم «السلايدات») لا إلى `body` */
function focusSteady(from: HTMLElement) {
  const group = from.closest("[data-controls]");
  const steady = ["[data-session-pause]", '[data-tool="ask"]:not(:disabled)', '[data-tool="slides"]']
    .map((selector) => group?.querySelector<HTMLElement>(selector))
    .find((element) => element);
  steady?.focus();
}

/** زرّ موقف: كلمته قصيرة، واسمه الكامل `label` في `aria-label` و`title`؛ كهرماني للأساسي ومحدّد الإطار لغيره. يلتفّ نصّه الطويل. */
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

/** زرّ يظهر ويزول بحسب حالة الجلسة. إن زال وهو على التركيز نُقل التركيز قبل إزالته من الشجرة، فلا يسقط. */
function TransientButton(props: React.ComponentProps<typeof Pill>) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => {
    if (ref.current && document.activeElement === ref.current) focusSteady(ref.current);
  }, []);
  return <Pill ref={ref} {...props} />;
}

/** زرّ موقف من النموذج */
export function SituationPill({ button }: { button: SituationButton }) {
  const Button = button.transient ? TransientButton : Pill;
  return (
    <Button tone={button.tone} label={button.label} onClick={button.onClick}>
      {button.text}
    </Button>
  );
}

/** «وقّف/شغّل»: دائرة محدّدة الإطار، 64px على سطح الشريط السفلي وبجانب السبورة، و56px في سطح `wide` */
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

/** لا شيء يُوقَف: وجه بيكان مكان «وقّف» وبمقاسه، يتكلّم ما دام مقطع يُسمع */
export function TutorGlyph({ speaking }: { speaking: boolean }) {
  return (
    <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center text-ink-2 wide:h-14 wide:w-14">
      <BecanGlyph speaking={speaking} className="h-8 w-10 wide:h-7 wide:w-9" />
    </span>
  );
}

/** حالة الشرح: نبضة خضراء هادئة (2.6ث) و«يشرح الآن» أثناء الشرح وحده، ونقطة محايدة لغيره، و`sub` سطر تحتها. */
export function PhaseStatus({ phase, sub = null, ref }: { phase: Phase; sub?: string | null; ref?: Ref<HTMLParagraphElement> }) {
  const t = useTranslations("Session");
  const live = phase === "live";
  const label = phase === "idle" ? "" : t(`phase.${phase}`);
  return (
    <p ref={ref} role="status" className="flex min-w-0 items-center gap-3">
      {label ? (
        <span aria-hidden="true" className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          {live || phase === "connecting" ? (
            <span className={`absolute h-2.5 w-2.5 rounded-pill motion-safe:animate-speak ${live ? "bg-live" : "bg-ink-2"}`} />
          ) : null}
          <span className={`relative h-2.5 w-2.5 rounded-pill ${live ? "bg-live" : "bg-ink-2"}`} />
        </span>
      ) : null}
      <span className="flex min-w-0 flex-col leading-snug">
        <span className={`text-sm font-semibold ${live ? "text-live" : "text-ink"}`}>{label}</span>
        {sub ? <span className="text-xs text-ink-2">{sub}</span> : null}
      </span>
    </p>
  );
}

/** وتيرة الشرح: قائمة Radix (تركيز وEscape وبوابة) بثلاثة اختيارات؛ الاختيار قرار صريح فيُرسل حين يتغيّر. الزرّ من الترتيب
    (`trigger`، يأخذ اسم الوتيرة الحالية). البوابة خارج سطح الجلسة فتعيد `data-theme` و`data-surface`. */
export function PaceMenu({
  pace,
  onPace,
  className,
  children,
}: {
  pace: Pace;
  onPace: (pace: Pace) => void;
  className: string;
  /** محتوى الزرّ */
  children: (name: string) => ReactNode;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const name = t(`paceOptions.${pace}`);
  return (
    <DropdownMenu.Root dir={locale === "ar" ? "rtl" : "ltr"}>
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
              {PACES.map((option) => (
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

/** «تعذّر الاتصال» في مكان الشريط: «حاول مرة ثانية» الكهرماني و«ارجع للمقرر» */
export function ConnectionFailed({
  actions,
  group,
  className,
  center = false,
}: {
  actions: SessionActions;
  /** غلاف الشريط (`ControlsGroup`) بشكل الشريط الذي يحلّ محلّه */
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
 * «اسأل» في كل شريط: يفتح لوح المحادثة ويضع التركيز في صندوق الكتابة، أو يغلقه. مرساة جولة أول حصة (`data-tour`) ومرساة يعود
 * إليها التركيز (`data-tool`). معطّل حين لا يُفهم السؤال (`askable`)، ويبهت كالمعطّل بعد السقف وهو يعمل (اللوح يقول السبب).
 * `className` شكله في الشريط، و`wrap` غلافه (مرساة الجولة).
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

/** أزرار اختيار سؤال الفهم. `badges`: لوح الإجابة على الجوال، كل اختيار بعرض السطر وحرفه في مربّع كما على السبورة. */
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
      dir={lang === "ar" ? "rtl" : "ltr"}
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

/** حقل رقم سؤال الفهم (ADR 0005): تسميته ووحدته من الدرس بلغة الشرح، والرقم لاتيني دائمًا. */
export function NumberAnswer({
  lang,
  checkpoint,
  onAnswer,
  primary,
}: {
  lang: Lang;
  checkpoint: CheckpointView;
  onAnswer: (value: number, text: string) => void;
  /** «أجب» كهرماني ما لم يكن «كمّل» في الشريط (نقاش مفتوح فوق السؤال) أو سؤال منطوق */
  primary: boolean;
}) {
  const t = useTranslations("Session");
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const dir = lang === "ar" ? "rtl" : "ltr";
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

/** ما يقوله الشريط تحت أزراره حين رفضت النواة قفزة الفهرس */
export function JumpFailed() {
  const t = useTranslations("Session");
  return <p role="alert" className="text-center text-sm leading-base text-ink-2">{t("jumpFailed")}</p>;
}

/** حقل الرقم يُعاد مع كل محاولة جديدة (المحاولة الثانية بحقل فارغ) */
export const numberKey = (checkpoint: CheckpointView) => `number-${checkpoint.attempt}`;

/** هل يُرسم حقل الرقم؟ (سؤال رقمي بحقل معرَّف) */
export const asksNumber = (checkpoint: CheckpointView) => checkpoint.type === "number" && checkpoint.field !== null;

