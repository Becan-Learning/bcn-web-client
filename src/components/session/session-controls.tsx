"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { parseNumber, type Lang, type Pace, type SessionSnapshot } from "@becan/player";
import { ListIcon } from "@/components/becan/icons";
import { canRestartAtNewPace, OutlineDrawer } from "./outline-drawer";
import type { OutlineSource } from "./use-lesson-topics";

/* شريط التحكّم أسفل المسرح — الفعل في الثلث السفلي (النمط ١٠). زرّ كهرماني واحد في كل لحظة (النمط ٨):
   ما يتقدّم به الطالب الآن. الباقي محدّد الإطار.

   ما يُعرض مشتقّ من لقطة الجلسة وحدها: التحية تنتظر البدء أو المتابعة، ونهاية الدرس تنتظر
   المتابعة، وسؤال الفهم ينتظر نقرة على المسرح أو رقمًا في الحقل أسفله، ونهاية الفصل تعيد إلى المقرر.

   التنقّل: زرّ الفهرس (يفتح لوح الدروس والمواضيع والوتيرة)، و«ارجع لمكانك» ما دامت النواة تعرضه بعد قفزة،
   و«أعد هذا الموضوع بالوتيرة الجديدة» حين تختلف وتيرة الموضوع الجاري عن وتيرة الجلسة. وفصل مُنهى يعرض
   «اختر درسًا» زرًّا أساسيًا يفتح الفهرس. الأزرار العابرة (الرجوع، الإعادة) بعد الثابتة كي لا تزيح ما تحتها. */

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill bg-pressable px-6 font-semibold text-on-pressable";
const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2";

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
  outline,
  ask,
}: {
  snapshot: SessionSnapshot;
  /** لغة الشرح — تسمية حقل الرقم محتوى بلغتها لا بلغة الواجهة */
  lang: Lang;
  actions: SessionActions;
  /** دروس الفصل لفهرس الحصة؛ بدونه لا فهرس ولا تنقّل */
  outline?: OutlineSource;
  /** صندوق «اسأل» (W4): يشغل وسط الشريط حيث لا يعرض غيره حقلًا */
  ask?: ReactNode;
}) {
  const t = useTranslations("Session");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const outlineButton = useRef<HTMLButtonElement>(null);
  /* من فتح اللوح يستعيد التركيز عند إغلاقه؛ فإن زال (القفزة غيّرت الشاشة) رجع التركيز إلى زرّ الفهرس */
  const opener = useRef<HTMLElement | null>(null);
  const pauseButton = useRef<HTMLButtonElement>(null);
  /* قفزة رفضتها النواة (مثلًا موضوع حُذف بعد إعادة النشر): تُقال في الشريط ما دام الموضع لم يتغيّر */
  const place = `${snapshot.lesson}/${snapshot.topic}`;
  const [jumpFailedAt, setJumpFailedAt] = useState<string | null>(null);
  const jump = (to: { lesson: string; topic?: string }) => {
    setJumpFailedAt(null);
    void actions.jump(to).then((ok) => {
      if (!ok) setJumpFailedAt(place);
    });
  };
  /* زرّ عابر يزول وهو على التركيز (انتهت مهلة الرجوع، أو لحقت الوتيرة): التركيز إلى زرّ ثابت لا إلى `body` */
  const keepFocus = () => (pauseButton.current ?? outlineButton.current)?.focus();
  const openOutline = (event: React.MouseEvent<HTMLElement>) => {
    opener.current = event.currentTarget;
    setOutlineOpen(true);
  };

  if (snapshot.error) {
    /* لا يعود اللوح مفتوحًا فوق الشريط بعد «جرّب مرة ثانية» */
    if (outlineOpen) setOutlineOpen(false);
    return (
      <Bar>
        <p role="alert" className="min-w-0 flex-1 leading-base text-ink-2">{t("connectionFailed")}</p>
        <button type="button" onClick={actions.retry} className={PRIMARY}>{t("retry")}</button>
        <button type="button" onClick={actions.backToCourse} className={SECONDARY}>{t("backCourse")}</button>
      </Bar>
    );
  }

  const { phase, playback } = snapshot;
  const checkpoint = playback?.checkpoint ?? null;
  const awaiting = phase === "checkpoint" && checkpoint?.awaiting === true;
  const pausable = isPausable(snapshot);
  const chapterFinished = phase === "greeting" && snapshot.resume?.finished === true;
  /* بعد نهاية الحصة (وقت أو خمول) ترفض النواة كل أمر */
  const navigable = outline !== undefined && snapshot.ended === null && phase !== "time-up";
  /* نقاش مفتوح (ADR 0009): الشرح موقوف ولا يستأنف إلا بـ«كمّل». في الموضوع والمقدّمة وسؤال الفهم يقدّم الشريط «كمّل»
     بدل «شغّل»؛ وفي التحية ونهايتي الدرس والفصل لزرّها الأساسي معناه (يُنهي النقاش ثم يفعل ما يفعله) */
  const discussing = snapshot.discussion !== null && (phase === "topic" || phase === "intro" || phase === "checkpoint");
  const askable = ask !== undefined && snapshot.ended === null && phase !== "time-up";

  return (
    <Bar>
      {navigable && !chapterFinished ? (
        <button ref={outlineButton} type="button" onClick={openOutline} className={`${SECONDARY} gap-2`}>
          <ListIcon className="h-5 w-5 shrink-0" />
          {t("outline")}
        </button>
      ) : null}

      {pausable && snapshot.discussion === null ? (
        <button ref={pauseButton} data-session-pause data-tour="pause" type="button" onClick={actions.togglePause} className={SECONDARY}>
          {isSpeaking(snapshot) ? t("pause") : t("play")}
        </button>
      ) : null}

      {canRestartAtNewPace(snapshot) ? (
        <TransientButton onLost={keepFocus} onClick={actions.restartTopic} className={SECONDARY}>{t("restartTopic")}</TransientButton>
      ) : null}

      {snapshot.back ? (
        <TransientButton onLost={keepFocus} onClick={actions.back} className={SECONDARY}>{t("backToPlace")}</TransientButton>
      ) : null}

      {askable ? ask : null}

      {/* التحية: لا استئناف فـ«ابدأ»؛ استئناف فـ«كمّل» أو إعادة الدرس؛ وفصل مُنهى «اختر درسًا» من الفهرس
          أو إعادة الدرس */}
      {phase === "greeting" && !snapshot.resume ? (
        <button type="button" onClick={actions.start} className={`${PRIMARY} ms-auto`}>{t("begin")}</button>
      ) : null}
      {phase === "greeting" && snapshot.resume && !snapshot.resume.finished ? (
        <>
          <button type="button" onClick={actions.startOver} className={SECONDARY}>{t("startLessonOver")}</button>
          <button type="button" onClick={actions.continue} className={`${PRIMARY} ms-auto`}>{t("continueFrom")}</button>
        </>
      ) : null}
      {chapterFinished && navigable ? (
        <>
          <button type="button" onClick={actions.startOver} className={SECONDARY}>{t("startLessonOver")}</button>
          <button ref={outlineButton} type="button" onClick={openOutline} className={`${PRIMARY} ms-auto`}>{t("chooseLesson")}</button>
        </>
      ) : null}
      {chapterFinished && !navigable ? (
        <button type="button" onClick={actions.startOver} className={`${PRIMARY} ms-auto`}>{t("startLessonOver")}</button>
      ) : null}

      {phase === "lesson-end" ? (
        <button type="button" onClick={actions.continue} className={`${PRIMARY} ms-auto`}>
          {snapshot.next ? t("nextLesson", { lesson: snapshot.next.title[lang] }) : t("continue")}
        </button>
      ) : null}

      {phase === "chapter-end" ? (
        <button type="button" onClick={actions.backToCourse} className={`${PRIMARY} ms-auto`}>{t("backCourse")}</button>
      ) : null}

      {discussing && !awaiting ? (
        <TransientButton onLost={keepFocus} onClick={actions.continue} className={`${PRIMARY} ms-auto`}>{t("continue")}</TransientButton>
      ) : null}

      {awaiting && checkpoint ? (
        <>
          {checkpoint.type === "number" && checkpoint.field ? (
            <NumberAnswer
              key={checkpoint.attempt}
              lang={lang}
              label={checkpoint.field.label}
              unit={checkpoint.field.unit}
              onAnswer={actions.answerNumber}
            />
          ) : (
            <>
              <p className="min-w-0 flex-1 text-sm leading-base text-ink-2">{t("tapAnswer")}</p>
              {/* مكافئ النقر لمن لا يملك مؤشرًا (لوحة مفاتيح، قارئ شاشة): مخفي بصريًا ويظهر حين يأخذ أحدُ أزراره التركيز،
                  فلا يكرّر للجميع ما يرونه على المسرح */}
              <div className="sr-only focus-within:not-sr-only focus-within:basis-full">
                <ChoiceButtons lang={lang} checkpoint={checkpoint} onChoose={actions.answerChoice} />
              </div>
            </>
          )}
          <button type="button" onClick={actions.skip} className={SECONDARY}>{t("skip")}</button>
          {discussing ? <TransientButton onLost={keepFocus} onClick={actions.continue} className={PRIMARY}>{t("continue")}</TransientButton> : null}
        </>
      ) : null}

      {navigable ? (
        <OutlineDrawer
          open={outlineOpen}
          onOpenChange={setOutlineOpen}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = opener.current?.isConnected ? opener.current : outlineButton.current;
            target?.focus();
          }}
          snapshot={snapshot}
          lang={lang}
          outline={outline}
          actions={{ ...actions, jump }}
        />
      ) : null}

      {jumpFailedAt === place ? (
        <p role="alert" className="basis-full text-sm leading-base text-ink-2">{t("jumpFailed")}</p>
      ) : null}
    </Bar>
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

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <div data-tour="controls" className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line bg-surface px-3 py-3 md:px-4">
      {children}
    </div>
  );
}

/** حقل رقم سؤال الفهم تحت المسرح (ADR 0005): تسميته ووحدته من الدرس بلغة الشرح، والرقم لاتيني دائمًا. */
function NumberAnswer({
  lang,
  label,
  unit,
  onAnswer,
}: {
  lang: Lang;
  label: string;
  unit: string;
  onAnswer: (value: number, text: string) => void;
}) {
  const t = useTranslations("Session");
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const dir = lang === "ar" ? "rtl" : "ltr";

  return (
    <form
      noValidate
      className="flex min-w-0 flex-1 flex-wrap items-center gap-3"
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
      <button type="submit" className={PRIMARY}>{t("answer")}</button>
      {invalid ? (
        <p id="number-answer-error" role="alert" className="basis-full text-sm text-ink-2">{t("numberInvalid")}</p>
      ) : null}
    </form>
  );
}
