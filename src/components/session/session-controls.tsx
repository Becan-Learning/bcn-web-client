"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslations } from "next-intl";
import { parseNumber, type Lang, type Pace, type SessionSnapshot } from "@becan/player";
import { BecanGlyph } from "@/components/becan/becan-face";
import { ChatIcon, LeaveIcon, ListIcon, PauseIcon, PlayIcon, SlidesIcon } from "@/components/becan/icons";
import { canRestartAtNewPace } from "./session-outline";

/* شريط التحكّم تحت المسرح — بشكل شريط الجلسة القديم: كبسولة واحدة في الوسط، في بدايتها «اسأل» والكتابة، وفي وسطها
   زرّ التشغيل والإيقاف (أو وجه بيكان حين لا شيء يُوقَف)، وفي نهايتها الشرائح والفهرس وإنهاء الحصة. فوقها سطر الحالة
   (حالة السؤال والباقي من الحصة) وصفّ ما يطلبه الموقف الآن. الفعل في الثلث السفلي (النمط ١٠).

   زرّ كهرماني واحد في كل لحظة (النمط ٨): ما يتقدّم به الطالب الآن («ابدأ»، «كمّل»، «الدرس التالي»…) في صفّ الموقف؛ وحين
   لا يطلب الموقف شيئًا يصير «اسأل» هو الكهرماني كما كان في الشريط القديم. الباقي محدّد الإطار أو أيقونات على سطح الكبسولة.

   ما يُعرض مشتقّ من لقطة الجلسة وحدها: التحية تنتظر البدء أو المتابعة، ونهاية الدرس تنتظر المتابعة، وسؤال الفهم ينتظر نقرة
   على المسرح أو رقمًا في الحقل، ونهاية الفصل تعيد إلى المقرر. الأزرار العابرة («ارجع لمكانك»، «أعد الموضوع») قبل الثابتة كي
   لا تزيح ما بعدها، وإن زالت وهي على التركيز انتقل التركيز إلى «وقّف» أو زرّ الفهرس. */

const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-pill bg-pressable px-5 font-semibold text-on-pressable";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-pill border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2";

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

/** أدوات الكبسولة التي تفتح ما حول المسرح: المحادثة والشرائح والفهرس، وإنهاء الحصة. `opener` يستعيد التركيز عند الإغلاق. */
export type SessionTools = {
  chat: boolean;
  onChat: (opener: HTMLElement) => void;
  slides: boolean;
  onSlides: () => void;
  /** الفهرس مفتوح (العمود ممدود، أو الورقة على الجوال); بلا `onOutline` لا فهرس */
  outline: boolean;
  onOutline?: (opener: HTMLElement) => void;
  onEnd: (opener: HTMLElement) => void;
};

/** «اسأل» في الشريط (W4، W6): زرّ السؤال بالصوت، وما يحلّ محلّ الكبسولة أثناء السؤال المنطوق، وسطر حالته. */
export type AskSlot = {
  /** زرّ «اسأل»؛ `primary` حين لا زرّ كهرماني غيره في الشريط */
  button: (primary: boolean) => ReactNode;
  /** أثناء التجهيز والإصغاء يحلّ محلّ أدوات الكبسولة («ألغِ» و«أرسل سؤالك») */
  recorder: ReactNode | null;
  /** منطقة الحالة (`role="status"`) وزرّ «اضغط لتسمع الإجابة» */
  status: ReactNode;
};

/** هل يُسمع الآن صوتٌ من النواة؟ مقطع عام يلعب فوق المسرح (تأكيد وتيرة أو «لا أقدر») صوتٌ مسموع. النواة (0.5.1) تُبقي `playing`
    صحيحًا حين كان المحجوز تحته يُشغَّل، لكن حين كان موقوفًا (وقّفه الطالب، أو تحية تنتظر، أو شاشة نهاية) يبقى `playing` كاذبًا
    والمقطع يُسمع: فالشرط `generic` باقٍ كي يقول الزرّ «وقّف» لا «شغّل»، وضغطه يقطع المقطع ويبقي الشرح موقوفًا. */
export function isSpeaking(snapshot: SessionSnapshot): boolean {
  const p = snapshot.playback;
  return p !== null && (p.playing || p.generic !== null);
}

/** هل الصوت يُشغَّل الآن أو أُوقف في منتصف مقطع؟ بعد انتهاء المقطع وانتظار الزرّ لا شيء يُوقَف. */
export function isPausable(snapshot: SessionSnapshot): boolean {
  const p = snapshot.playback;
  if (!p?.clip || snapshot.loading || p.checkpoint?.awaiting) return false;
  if (p.generic !== null) return true;
  return p.playing || p.positionMs < p.durationMs - 50;
}

export function SessionControls({
  snapshot,
  lang,
  actions,
  tools,
  ask,
  timeLeft,
  jumpFailed = false,
}: {
  snapshot: SessionSnapshot;
  /** لغة الشرح — تسمية حقل الرقم محتوى بلغتها لا بلغة الواجهة */
  lang: Lang;
  actions: SessionActions;
  /** أدوات الكبسولة؛ بدونها لا كبسولة أدوات (الأزرار التي يطلبها الموقف وحدها) */
  tools?: SessionTools;
  /** «اسأل» (W4، W6) */
  ask?: AskSlot;
  /** سطر الباقي من الحصة (آخر خمس دقائق) */
  timeLeft?: ReactNode;
  /** قفزة من الفهرس رفضتها النواة والموضع لم يتغيّر */
  jumpFailed?: boolean;
}) {
  const t = useTranslations("Session");
  const outlineButton = useRef<HTMLButtonElement>(null);
  const pauseButton = useRef<HTMLButtonElement>(null);
  /* زرّ عابر يزول وهو على التركيز (انتهت مهلة الرجوع، أو لحقت الوتيرة): التركيز إلى زرّ ثابت لا إلى `body` */
  const keepFocus = () => (pauseButton.current ?? outlineButton.current)?.focus();

  if (snapshot.error) {
    return (
      <Bar>
        <Row>
          <p role="alert" className="min-w-0 flex-1 basis-full text-center leading-base text-ink-2 sm:basis-auto">{t("connectionFailed")}</p>
          <button type="button" onClick={actions.retry} className={PRIMARY}>{t("retry")}</button>
          <button type="button" onClick={actions.backToCourse} className={SECONDARY}>{t("backCourse")}</button>
        </Row>
      </Bar>
    );
  }

  const { phase, playback } = snapshot;
  const checkpoint = playback?.checkpoint ?? null;
  const awaiting = phase === "checkpoint" && checkpoint?.awaiting === true;
  const pausable = isPausable(snapshot);
  const chapterFinished = phase === "greeting" && snapshot.resume?.finished === true;
  /* بعد نهاية الحصة (وقت أو خمول) ترفض النواة كل أمر */
  const live = snapshot.ended === null && phase !== "time-up";
  const navigable = tools?.onOutline !== undefined && live;
  /* نقاش مفتوح (ADR 0009): الشرح موقوف ولا يستأنف إلا بـ«كمّل». في الموضوع والمقدّمة وسؤال الفهم يقدّم الشريط «كمّل»
     بدل «شغّل»؛ وفي التحية ونهايتي الدرس والفصل لزرّها الأساسي معناه (يُنهي النقاش ثم يفعل ما يفعله) */
  const discussing = snapshot.discussion !== null && (phase === "topic" || phase === "intro" || phase === "checkpoint");
  const askable = ask !== undefined && live;
  const openOutline = (event: React.MouseEvent<HTMLElement>) => tools?.onOutline?.(event.currentTarget);

  /* أثناء السؤال المنطوق «أرسل سؤالك» في الكبسولة هو الكهرماني الوحيد، فما في صفّ الموقف محدّد الإطار */
  const recording = askable && ask.recorder !== null;
  const MAIN = recording ? SECONDARY : PRIMARY;
  /* صفّ الموقف: ما يطلبه الآن، والزرّ الكهرماني إن وُجد آخره */
  const context: ReactNode[] = [];
  let primary = false;
  if (canRestartAtNewPace(snapshot)) {
    context.push(<TransientButton key="restart" onLost={keepFocus} onClick={actions.restartTopic} className={SECONDARY}>{t("restartTopic")}</TransientButton>);
  }
  if (snapshot.back) {
    context.push(<TransientButton key="back" onLost={keepFocus} onClick={actions.back} className={SECONDARY}>{t("backToPlace")}</TransientButton>);
  }
  /* التحية: لا استئناف فـ«ابدأ»؛ استئناف فـ«كمّل» أو إعادة الدرس؛ وفصل مُنهى «اختر درسًا» من الفهرس أو إعادة الدرس */
  if (phase === "greeting" && !snapshot.resume) {
    primary = true;
    context.push(<button key="begin" type="button" onClick={actions.start} className={MAIN}>{t("begin")}</button>);
  }
  if (phase === "greeting" && snapshot.resume && !snapshot.resume.finished) {
    primary = true;
    context.push(
      <button key="over" type="button" onClick={actions.startOver} className={SECONDARY}>{t("startLessonOver")}</button>,
      <button key="continue" type="button" onClick={actions.continue} className={MAIN}>{t("continueFrom")}</button>,
    );
  }
  if (chapterFinished) {
    primary = true;
    if (navigable) {
      context.push(
        <button key="over" type="button" onClick={actions.startOver} className={SECONDARY}>{t("startLessonOver")}</button>,
        <button key="choose" type="button" onClick={openOutline} className={MAIN}>{t("chooseLesson")}</button>,
      );
    } else {
      context.push(<button key="over" type="button" onClick={actions.startOver} className={MAIN}>{t("startLessonOver")}</button>);
    }
  }
  if (phase === "lesson-end") {
    primary = true;
    context.push(
      <button key="next" type="button" onClick={actions.continue} className={MAIN}>
        {snapshot.next ? t("nextLesson", { lesson: snapshot.next.title[lang] }) : t("continue")}
      </button>,
    );
  }
  if (phase === "chapter-end") {
    primary = true;
    context.push(<button key="course" type="button" onClick={actions.backToCourse} className={MAIN}>{t("backCourse")}</button>);
  }
  if (discussing && !awaiting) {
    primary = true;
    context.push(<TransientButton key="go-on" onLost={keepFocus} onClick={actions.continue} className={MAIN}>{t("continue")}</TransientButton>);
  }
  if (awaiting && checkpoint) {
    if (checkpoint.type === "number" && checkpoint.field) {
      primary = true;
      context.push(
        <NumberAnswer
          key={`number-${checkpoint.attempt}`}
          lang={lang}
          label={checkpoint.field.label}
          unit={checkpoint.field.unit}
          onAnswer={actions.answerNumber}
          primary={!discussing && !recording}
        />,
      );
    } else {
      context.push(
        <p key="tap" className="text-sm leading-base text-ink-2">{t("tapAnswer")}</p>,
        /* مكافئ النقر لمن لا يملك مؤشرًا (لوحة مفاتيح، قارئ شاشة): مخفي بصريًا ويظهر حين يأخذ أحدُ أزراره التركيز،
           فلا يكرّر للجميع ما يرونه على المسرح */
        <div key="choices" className="sr-only focus-within:not-sr-only focus-within:basis-full">
          <ChoiceButtons lang={lang} checkpoint={checkpoint} onChoose={actions.answerChoice} />
        </div>,
      );
    }
    context.push(<button key="skip" type="button" onClick={actions.skip} className={SECONDARY}>{t("skip")}</button>);
    if (discussing) {
      primary = true;
      context.push(<TransientButton key="go-on" onLost={keepFocus} onClick={actions.continue} className={MAIN}>{t("continue")}</TransientButton>);
    }
  }

  const speaking = isSpeaking(snapshot);
  const showPause = pausable && snapshot.discussion === null;

  return (
    <Bar>
      {/* سطر الحالة: محجوز دائمًا فلا يقفز ما تحته حين يظهر */}
      <div className="flex min-h-5 max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-ink-2">
        {askable ? ask.status : null}
        {timeLeft}
      </div>

      {context.length > 0 ? <Row>{context}</Row> : null}

      {tools ? (
        <div className="relative max-w-full rounded-pill border border-line bg-panel px-1 py-0.5 shadow-lift md:px-1.5 md:py-1">
          {askable && ask.recorder ? (
            ask.recorder
          ) : (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
              <div data-tour="ask" className="flex items-center justify-start gap-1">
                {askable ? ask.button(!primary) : null}
                <IconBtn tool="chat" label={t("typeQuestion")} text={t("chatShort")} onClick={(event) => tools.onChat(event.currentTarget)} active={tools.chat}>
                  <ChatIcon />
                </IconBtn>
              </div>

              {showPause ? (
                <button
                  ref={pauseButton}
                  data-session-pause
                  data-tour="pause"
                  type="button"
                  onClick={actions.togglePause}
                  aria-label={speaking ? t("pause") : t("play")}
                  title={speaking ? t("pause") : t("play")}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-ink text-ground transition-transform motion-safe:active:scale-95"
                >
                  {speaking ? <PauseIcon className="h-5 w-5 md:h-4 md:w-4" /> : <PlayIcon className="h-5 w-5 md:h-4 md:w-4" />}
                </button>
              ) : (
                /* لا شيء يُوقَف: وجه بيكان كما في الشريط القديم، يتكلّم ما دام مقطع يُسمع */
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center text-ink-2">
                  <BecanGlyph speaking={speaking} className="h-6 w-8" />
                </span>
              )}

              <div className="flex items-center justify-end gap-1">
                <IconBtn label={t("slides")} onClick={tools.onSlides} active={tools.slides}>
                  <SlidesIcon />
                </IconBtn>
                {navigable ? (
                  <IconBtn ref={outlineButton} label={t("outline")} onClick={openOutline} active={tools.outline}>
                    <ListIcon />
                  </IconBtn>
                ) : null}
                <IconBtn label={t("end")} onClick={(event) => tools.onEnd(event.currentTarget)} disabled={!live}>
                  <LeaveIcon />
                </IconBtn>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {jumpFailed ? <p role="alert" className="text-center text-sm leading-base text-ink-2">{t("jumpFailed")}</p> : null}
    </Bar>
  );
}

/** زرّ الكبسولة: أيقونة على سطحها، أو أيقونة وكلمة. 44px للّمس و32px حين المؤشّر فأرة (كالشريط القديم). */
export function IconBtn({
  label,
  text,
  onClick,
  active,
  disabled,
  ref,
  tool,
  children,
}: {
  /** `data-tool`: مرساة يعود إليها التركيز حين يزول ما فتحه الزرّ */
  tool?: string;
  label: string;
  /** كلمة ظاهرة بجانب الأيقونة؛ بدونها يبقى الزرّ أيقونة وحدها. */
  text?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  disabled?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  const skin = disabled
    ? "bg-surface text-ink-2 opacity-45"
    : active
      ? "bg-ink text-ground"
      : "bg-surface text-ink-2 hover:text-ink";
  return (
    <button
      ref={ref}
      type="button"
      data-tool={tool}
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      className={`group/btn flex h-11 shrink-0 items-center justify-center rounded-pill pointer-fine:md:h-8 ${text ? "focus-visible:outline-none" : "w-11 pointer-fine:md:w-8"}`}
    >
      <span
        className={`inline-flex h-[34px] items-center justify-center rounded-pill transition-colors md:h-8 [&_svg]:h-[18px] [&_svg]:w-[18px] md:[&_svg]:h-4 md:[&_svg]:w-4 ${text ? "gap-1 px-2.5 text-sm font-semibold group-focus-visible/btn:outline-2 group-focus-visible/btn:outline-offset-2 group-focus-visible/btn:outline-ring" : "w-[34px] md:w-8"} ${skin}`}
      >
        {children}
        {text}
      </span>
    </button>
  );
}

function ChoiceButtons({
  lang,
  checkpoint,
  onChoose,
}: {
  lang: Lang;
  checkpoint: NonNullable<NonNullable<SessionSnapshot["playback"]>["checkpoint"]>;
  onChoose: (key: string) => void;
}) {
  return (
    <div role="group" aria-label={checkpoint.question} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className="flex flex-wrap gap-2">
      {checkpoint.choices.map((choice) => (
        <button
          key={choice.key}
          type="button"
          disabled={checkpoint.disabled.includes(choice.key)}
          onClick={() => onChoose(choice.key)}
          className={`${SECONDARY} text-start disabled:opacity-50`}
        >
          {choice.text}
        </button>
      ))}
    </div>
  );
}

/** زرّ يظهر ويزول بحسب حالة الجلسة. إن زال وهو على التركيز استُدعي `onLost` قبل إزالته من الشجرة، فينتقل التركيز بدل أن يسقط. */
function TransientButton({ onLost, ...props }: React.ComponentProps<"button"> & { onLost: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const lost = useRef(onLost);
  useEffect(() => {
    lost.current = onLost;
  });
  useLayoutEffect(() => () => {
    if (ref.current && document.activeElement === ref.current) lost.current();
  }, []);
  return <button ref={ref} type="button" {...props} />;
}

function Bar({ children }: { children: ReactNode }) {
  const t = useTranslations("Session");
  return (
    <div role="group" aria-label={t("controls")} data-tour="controls" className="flex shrink-0 flex-col items-center gap-2 px-2 pb-2 pt-1 md:px-3">
      {children}
    </div>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex max-w-full flex-wrap items-center justify-center gap-2">{children}</div>;
}

/** حقل رقم سؤال الفهم تحت المسرح (ADR 0005): تسميته ووحدته من الدرس بلغة الشرح، والرقم لاتيني دائمًا. */
function NumberAnswer({
  lang,
  label,
  unit,
  onAnswer,
  primary,
}: {
  lang: Lang;
  label: string;
  unit: string;
  onAnswer: (value: number, text: string) => void;
  /** «أجب» كهرماني ما لم يكن «كمّل» في الشريط (نقاش مفتوح فوق السؤال) */
  primary: boolean;
}) {
  const t = useTranslations("Session");
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const dir = lang === "ar" ? "rtl" : "ltr";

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
