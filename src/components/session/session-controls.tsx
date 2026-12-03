"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { parseNumber, type Lang, type Pace, type SessionSnapshot } from "@becan/player";
import { BecanGlyph } from "@/components/becan/becan-face";
import { ChatIcon, PauseIcon, PlayIcon, SlidesIcon } from "@/components/becan/icons";
import { canRestartAtNewPace } from "./session-outline";
import { useReducedMotion } from "./use-reduced-motion";

/* شريط التحكّم تحت المسرح: ثلاثة أسطح على صفّ واحد وزرّ التشغيل والإيقاف (أو وجه بيكان حين لا شيء يُوقَف) في **منتصفه
   تمامًا دائمًا**، فاصلًا بين جانبين: شبكة `1fr auto 1fr` يلتصق كل جانب منها بالمنتصف. **جانب البداية** (يمين في RTL ويسار في
   LTR) للأزرار الدائمة: «اسأل» الأبعد عن المنتصف ثم «السلايدات» بجانبه، وأي زرّ دائم جديد يُضاف في مصفوفة `permanent` بعد
   «السلايدات» فيقع أقرب إلى المنتصف. **جانب النهاية** لكل ما يظهر ويزول بحسب الموقف («ابدأ»، «كمّل»، «من الأول»، «الدرس التالي»،
   «المقرر»، «ارجع لمكانك»، «أعده بالوتيرة الجديدة»، «تخطَّ»، «كمّل» في النقاش…): العابر منها أولًا بجانب المنتصف ثم الأزرار
   الثابتة، والكهرماني آخرها وأبعدها. لا يتحرك شيء في الجانب الدائم ولا في المنتصف حين تأتي أزرار الموقف وتذهب؛ سطح الموقف
   وحده يتّسع وتضيق حافته الخارجية بحركة (`layout` من Motion، وبلا حركة حين يطلب النظام تقليلها).

   حين لا يتّسع جانب النهاية لأزراره (الجوال، أو زوج طويل مثل «الدرس التالي» و«المقرر») ينزل سطح الموقف إلى سطر ثانٍ
   تحت الأول في الوسط، ويبقى السطر الأول بجانبه الدائم ومنتصفه في مكانهما. يُقاس عرض الأزرار الطبيعي مقابل ما يبقى بين
   المنتصف وحافة الشريط (`useStacked`) فلا تعتمد النقطة على عرض الشاشة بل على ما يُعرض فعلًا. فوق ذلك سطر الحالة (حالة السؤال
   والباقي من الحصة)، وصفّ لما ليس زرًّا: حقل رقم سؤال الفهم وتلميح «انقر الإجابة» وأزرار الاختيار لقارئ الشاشة. الفعل في
   الثلث السفلي (النمط ١٠).

   أزرار الموقف بتسمية قصيرة ظاهرة (`Session.short.*`) واسمها الكامل في `aria-label` و`title`، فلا يضيع شيء على قارئ الشاشة
   ولا على من يمرّر المؤشّر. «اسأل» زرّ واحد: يفتح لوح المحادثة (يطويه إن كان مفتوحًا) ويضع التركيز في صندوق الكتابة داخله؛
   والكتابة أو الصوت يُختاران في اللوح (`ask-chat.tsx`). إنهاء الحصة في الشريط العلوي لا هنا، والفهرس من عموده (أو مسار الدروس
   على الجوال) لا من الشريط.

   زرّ كهرماني واحد في كل لحظة (النمط ٨): ما يتقدّم به الطالب الآن («ابدأ»، «كمّل»، «الدرس التالي»…)؛ وحين لا يطلب الموقف
   شيئًا يصير «اسأل» هو الكهرماني. وأثناء السؤال المنطوق «أرسل سؤالك» في اللوح هو الكهرماني الوحيد فيهبط ما في الشريط إلى
   محدّد الإطار. الباقي محدّد الإطار أو أيقونات على سطحه.

   ما يُعرض مشتقّ من لقطة الجلسة وحدها: التحية تنتظر البدء أو المتابعة، ونهاية الدرس تنتظر المتابعة، وسؤال الفهم ينتظر نقرة
   على المسرح أو رقمًا في الحقل، ونهاية الفصل تعيد إلى المقرر. الأزرار العابرة («ارجع لمكانك»، «أعد الموضوع») قبل الثابتة، وإن
   زالت وهي على التركيز انتقل التركيز إلى «وقّف» أو «اسأل». */

/* سطح من أسطح الشريط الثلاثة (البداية والمنتصف والنهاية): ارتفاع واحد لتبدو كشريط واحد */
const SURFACE = "flex min-h-[50px] items-center justify-center rounded-pill border border-line bg-panel shadow-lift md:min-h-[54px]";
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

/** أدوات الكبسولة: لوح المحادثة («اسأل») والسلايدات. `onOutline` يفتح الفهرس لزرّ «اختر درسًا» في نهاية الفصل (بلا فهرس لا زرّ).
    `opener` يستعيد التركيز عند الإغلاق. */
export type SessionTools = {
  /** لوح المحادثة مفتوح */
  chat: boolean;
  onChat: (opener: HTMLElement) => void;
  slides: boolean;
  onSlides: () => void;
  onOutline?: (opener: HTMLElement) => void;
};

/** «اسأل» في الشريط (W4، W6): ما يلزم الزرّ من حالة السؤال، وسطر حالته. الكتابة والصوت داخل اللوح لا هنا. */
export type AskSlot = {
  /** لا إجابات حيّة (W8): الزرّ يبهت، ويبقى يفتح اللوح ليُرى السبب والمحادثة */
  blocked: boolean;
  /** سؤال منطوق في التجهيز أو الإصغاء: «أرسل سؤالك» في اللوح هو الكهرماني الوحيد، فما في الشريط محدّد الإطار */
  recording: boolean;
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
  const reduce = useReducedMotion();
  const askButton = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const centre = useRef<HTMLDivElement>(null);
  const situation = useRef<HTMLDivElement>(null);
  const stacked = useStacked(grid, centre, situation);
  const pauseButton = useRef<HTMLButtonElement>(null);
  const slidesButton = useRef<HTMLButtonElement>(null);
  /* زرّ عابر يزول وهو على التركيز (انتهت مهلة الرجوع، أو لحقت الوتيرة): التركيز إلى زرّ ثابت لا إلى `body` */
  const keepFocus = () => {
    const stay = [pauseButton.current, askButton.current, slidesButton.current].find((button) => button && !button.disabled);
    stay?.focus();
  };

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

  /* أثناء السؤال المنطوق «أرسل سؤالك» في اللوح هو الكهرماني الوحيد، فما في الكبسولة محدّد الإطار */
  const recording = askable && ask.recording;
  const MAIN: Tone = recording ? "secondary" : "main";
  /* أزرار الموقف في الكبسولة: ما يطلبه الآن، والزرّ الكهرماني إن وُجد آخرها؛ وما ليس زرًّا في صفّ فوقها */
  const inside: ReactNode[] = [];
  const above: ReactNode[] = [];
  let primary = false;
  if (canRestartAtNewPace(snapshot)) {
    inside.push(<TransientButton key="restart" tone="secondary" label={t("restartTopic")} onLost={keepFocus} onClick={actions.restartTopic}>{t("short.restartTopic")}</TransientButton>);
  }
  if (snapshot.back) {
    inside.push(<TransientButton key="back" tone="secondary" label={t("backToPlace")} onLost={keepFocus} onClick={actions.back}>{t("short.backToPlace")}</TransientButton>);
  }
  /* التحية: لا استئناف فـ«ابدأ»؛ استئناف فـ«كمّل» أو إعادة الدرس؛ وفصل مُنهى «اختر درسًا» من الفهرس أو إعادة الدرس */
  if (phase === "greeting" && !snapshot.resume) {
    primary = true;
    inside.push(<Pill key="begin" tone={MAIN} label={t("begin")} onClick={actions.start}>{t("short.begin")}</Pill>);
  }
  if (phase === "greeting" && snapshot.resume && !snapshot.resume.finished) {
    primary = true;
    inside.push(
      <Pill key="over" tone="secondary" label={t("startLessonOver")} onClick={actions.startOver}>{t("short.startLessonOver")}</Pill>,
      <Pill key="continue" tone={MAIN} label={t("continueFrom")} onClick={actions.continue}>{t("short.continueFrom")}</Pill>,
    );
  }
  if (chapterFinished) {
    primary = true;
    if (navigable) {
      inside.push(
        <Pill key="over" tone="secondary" label={t("startLessonOver")} onClick={actions.startOver}>{t("short.startLessonOver")}</Pill>,
        <Pill key="choose" tone={MAIN} label={t("chooseLesson")} onClick={openOutline}>{t("short.chooseLesson")}</Pill>,
      );
    } else {
      inside.push(<Pill key="over" tone={MAIN} label={t("startLessonOver")} onClick={actions.startOver}>{t("short.startLessonOver")}</Pill>);
    }
  }
  if (phase === "lesson-end") {
    primary = true;
    inside.push(
      <Pill
        key="next"
        tone={MAIN}
        label={snapshot.next ? t("nextLesson", { lesson: snapshot.next.title[lang] }) : t("continue")}
        onClick={actions.continue}
      >
        {snapshot.next ? t("short.nextLesson") : t("continue")}
      </Pill>,
    );
  }
  if (phase === "chapter-end") {
    primary = true;
    inside.push(<Pill key="course" tone={MAIN} label={t("backCourse")} onClick={actions.backToCourse}>{t("short.backCourse")}</Pill>);
  }
  if (discussing && !awaiting) {
    primary = true;
    inside.push(<TransientButton key="go-on" tone={MAIN} label={t("continue")} onLost={keepFocus} onClick={actions.continue}>{t("continue")}</TransientButton>);
  }
  if (awaiting && checkpoint) {
    if (checkpoint.type === "number" && checkpoint.field) {
      primary = true;
      above.push(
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
      above.push(
        <p key="tap" className="text-sm leading-base text-ink-2">{t("tapAnswer")}</p>,
        /* مكافئ النقر لمن لا يملك مؤشرًا (لوحة مفاتيح، قارئ شاشة): مخفي بصريًا ويظهر حين يأخذ أحدُ أزراره التركيز،
           فلا يكرّر للجميع ما يرونه على المسرح */
        <div key="choices" className="sr-only focus-within:not-sr-only focus-within:basis-full">
          <ChoiceButtons lang={lang} checkpoint={checkpoint} onChoose={actions.answerChoice} />
        </div>,
      );
    }
    inside.push(<Pill key="skip" tone="secondary" label={t("skip")} onClick={actions.skip}>{t("short.skip")}</Pill>);
    if (discussing) {
      primary = true;
      inside.push(<TransientButton key="go-on" tone={MAIN} label={t("continue")} onLost={keepFocus} onClick={actions.continue}>{t("continue")}</TransientButton>);
    }
  }

  const speaking = isSpeaking(snapshot);
  const showPause = pausable && snapshot.discussion === null;

  /* جانب البداية: الأزرار الدائمة، الأبعد عن المنتصف أولًا. زرّ دائم جديد يُضاف بعد «السلايدات» فيقع أقرب إلى المنتصف. */
  const permanent: { key: string; attrs?: { "data-tour": string }; node: ReactNode }[] = tools
    ? [
        {
          key: "ask",
          attrs: { "data-tour": "ask" },
          node: (
            <IconBtn
              ref={askButton}
              tool="ask"
              label={t("ask.open")}
              text={t("ask.open")}
              onClick={(event) => tools.onChat(event.currentTarget)}
              active={tools.chat}
              disabled={!askable}
              dim={askable && ask.blocked}
              variant={askable && !recording && !primary && !tools.chat ? "primary" : "outlined"}
            >
              <ChatIcon />
            </IconBtn>
          ),
        },
        {
          key: "slides",
          node: (
            <IconBtn ref={slidesButton} label={t("slides")} onClick={tools.onSlides} active={tools.slides}>
              <SlidesIcon />
            </IconBtn>
          ),
        },
      ]
    : [];

  return (
    <Bar>
      {/* سطر الحالة: محجوز دائمًا فلا يقفز ما تحته حين يظهر */}
      <div className="flex min-h-5 max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-ink-2">
        {askable ? ask.status : null}
        {timeLeft}
      </div>

      {above.length > 0 ? <Row>{above}</Row> : null}

      {tools || inside.length > 0 ? (
        <div
          ref={grid}
          data-stacked={stacked}
          className="grid w-full max-w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-x-2 gap-y-2"
        >
          {tools ? (
            <>
              {/* جانب البداية: الدائم. الأول في DOM هو الأبعد عن المنتصف، والأخير الأقرب إليه */}
              <div className={`${SURFACE} col-start-1 row-start-1 justify-self-end gap-1 px-1 md:px-1.5`}>
                {permanent.map((item) => <div key={item.key} {...item.attrs} className="flex items-center">{item.node}</div>)}
              </div>

              {/* المنتصف: يفصل الجانبين ولا يتحرك */}
              <div ref={centre} className={`${SURFACE} col-start-2 row-start-1 p-0.5 md:p-1`}>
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
              </div>
            </>
          ) : null}

          {inside.length > 0 ? (
            /* جانب النهاية: ما يطلبه الموقف الآن. الأقرب إلى المنتصف أولًا والكهرماني آخرًا. نصف القطر ثابت بالبكسل (28 ≥ نصف
               ارتفاع الصفّ) كي يصحّحه Motion أثناء الحركة. نازلًا إلى سطر ثانٍ يلتفّ عند الضيق القاهر */
            <Lay
              reduce={reduce}
              ref={situation}
              data-situation
              className={`${SURFACE} max-w-full gap-1 px-1 md:px-1.5 ${
                !tools || stacked ? "col-span-3 row-start-2 flex-wrap justify-self-center" : "col-start-3 row-start-1 justify-self-start"
              } ${tools ? "" : "row-start-1"}`}
              style={{ borderRadius: 28 }}
              capsule
            >
              {inside.map((item) => (
                <Lay key={(item as { key: string }).key} reduce={reduce} className="flex max-w-full items-center">{item}</Lay>
              ))}
            </Lay>
          ) : null}
        </div>
      ) : null}

      {jumpFailed ? <p role="alert" className="text-center text-sm leading-base text-ink-2">{t("jumpFailed")}</p> : null}
    </Bar>
  );
}

/** هل ينزل سطح الموقف إلى سطر ثانٍ؟ حين يزيد عرض أزراره الطبيعي (مجموع عروضها وفجواتها وحشوه) عمّا بين المنتصف وحافة الشريط.
    القياس لا يتأثر بالنزول نفسه فلا تذبذب. يُعاد عند كل رسم (الأزرار تتبدّل) وعند تغيّر عرض الشريط. */
function useStacked(
  grid: React.RefObject<HTMLDivElement | null>,
  centre: React.RefObject<HTMLDivElement | null>,
  situation: React.RefObject<HTMLDivElement | null>,
): boolean {
  const [stacked, setStacked] = useState(false);
  const observer = useRef<ResizeObserver | null>(null);
  const latest = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const g = grid.current;
    const c = centre.current;
    const s = situation.current;
    if (!g || !c || !s) return;
    const measure = () => {
      const px = (value: string) => parseFloat(value) || 0;
      const gs = getComputedStyle(g);
      const ss = getComputedStyle(s);
      const kids = [...s.children] as HTMLElement[];
      const natural =
        kids.reduce((width, kid) => width + kid.offsetWidth, 0) +
        px(ss.columnGap) * Math.max(0, kids.length - 1) +
        px(ss.paddingInlineStart) + px(ss.paddingInlineEnd) + px(ss.borderInlineStartWidth) + px(ss.borderInlineEndWidth);
      const room = (g.clientWidth - c.offsetWidth - 2 * px(gs.columnGap)) / 2;
      setStacked(natural > room);
    };
    latest.current = measure;
    measure();
    if (typeof ResizeObserver === "undefined") return;
    observer.current ??= new ResizeObserver(() => latest.current());
    observer.current.disconnect();
    observer.current.observe(g);
    observer.current.observe(s);
    for (const kid of s.children) observer.current.observe(kid);
  });
  useLayoutEffect(() => () => observer.current?.disconnect(), []);
  return stacked;
}

/** عنصر في سطح الموقف بحركة موضعه (أو مقاسه للكبسولة نفسها) حين يتغيّر ما حوله؛ بلا حركة حين يطلب النظام تقليلها */
function Lay({
  reduce,
  capsule = false,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"> & { reduce: boolean; capsule?: boolean }) {
  if (reduce) return <div {...props}>{children}</div>;
  return (
    <motion.div layout={capsule ? true : "position"} transition={{ duration: 0.2, ease: "easeOut" }} {...props}>
      {children}
    </motion.div>
  );
}

/** زرّ الكبسولة: أيقونة على سطحها، أو أيقونة وكلمة. 44px للّمس و32px حين المؤشّر فأرة (كالشريط القديم). */
export function IconBtn({
  label,
  text,
  onClick,
  active,
  disabled,
  dim,
  variant,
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
  /** يبهت كالمعطَّل وهو يعمل (الزرّ يفتح لوحًا يُقرأ فيه السبب) */
  dim?: boolean;
  /** `primary` كهرماني (مرة واحدة في الشاشة)، و`outlined` محدّد الإطار */
  variant?: "primary" | "outlined";
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  const skin = disabled
    ? "bg-surface text-ink-2 opacity-45"
    : active
      ? "bg-ink text-ground"
      : variant === "primary"
        ? "bg-pressable text-on-pressable group-hover/btn:bg-pressable/90"
        : variant === "outlined"
          ? "border border-line text-ink-2 group-hover/btn:text-ink"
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
        className={`inline-flex h-[34px] items-center justify-center rounded-pill transition-colors md:h-8 [&_svg]:h-[18px] [&_svg]:w-[18px] md:[&_svg]:h-4 md:[&_svg]:w-4 ${text ? "gap-1 px-2.5 text-sm font-semibold group-focus-visible/btn:outline-2 group-focus-visible/btn:outline-offset-2 group-focus-visible/btn:outline-ring" : "w-[34px] md:w-8"} ${dim ? "opacity-45" : ""} ${skin}`}
      >
        {children}
        {text}
      </span>
    </button>
  );
}

type Tone = "main" | "secondary";

/** زرّ موقف في سطح الموقف: كلمته قصيرة، واسمه الكامل `label` في `aria-label` و`title`؛ بارتفاع أزرارها (44px للّمس، 32px للفأرة)، كهرماني للأساسي ومحدّد الإطار لغيره. يلتفّ نصّه الطويل. */
function Pill({ tone, label, ref, className, children, ...props }: React.ComponentProps<"button"> & { tone: Tone; label: string }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={`group/pill flex min-h-11 max-w-full shrink-0 items-center justify-center rounded-pill focus-visible:outline-none pointer-fine:md:min-h-8 ${className ?? ""}`}
    >
      <span
        className={`inline-flex min-h-[34px] max-w-full items-center justify-center rounded-pill px-4 py-1 text-center text-sm font-semibold leading-tight transition-colors group-focus-visible/pill:outline-2 group-focus-visible/pill:outline-offset-2 group-focus-visible/pill:outline-ring md:min-h-8 ${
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
function TransientButton({ onLost, ...props }: React.ComponentProps<typeof Pill> & { onLost: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const lost = useRef(onLost);
  useEffect(() => {
    lost.current = onLost;
  });
  useLayoutEffect(() => () => {
    if (ref.current && document.activeElement === ref.current) lost.current();
  }, []);
  return <Pill ref={ref} {...props} />;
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
