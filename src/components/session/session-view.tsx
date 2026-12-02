"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Session, SessionSnapshot } from "@becan/player";
import { useRouter } from "@/i18n/navigation";
import { ContentNotFoundError, type ContentOrigins } from "@/lib/session/content";
import { openSession, type OpenedSession } from "@/lib/session/open-session";
import { createProgressWriter } from "@/lib/session/progress";
import {
  getExplanationLanguage,
  getServerExplanationLanguage,
  resolveExplanationLanguage,
  sessionLang,
  setExplanationLanguage,
  subscribeExplanationLanguage,
  type ExplanationLanguage,
} from "./explanation-language";
import { loadChapterFiles, startPlayback, unlockAudio, type LoadedChapter } from "./play-session";
import { RemainingMinutes } from "./remaining-minutes";
import { SessionComingSoon, SessionShell as Shell } from "./session-start";
import { isPausable, SessionControls, type SessionActions } from "./session-controls";
import { LanguageChoice, RotateNotice } from "./session-parts";
import { TopBar, type Phase } from "./top-bar";
import { usePortraitPhone } from "./use-portrait-phone";
import { useReducedMotion } from "./use-reduced-motion";
import { useSupportHint } from "./use-support-hint";

/* شاشة الجلسة على نواة الجلسة (bcn-stage): تُفتح الحصة بـ`POST /sessions` ثم تُشغَّل الفصل
   من التحية إلى نهايته. لا غرفة ولا وكيل هنا — الصوت من الشبكة على ساعة الصوت، والمسرح يرسمه المحرّك،
   وسؤال الفهم يُدار على الجهاز. التطبيق يقدّم الأزرار فقط ويحفظ ما تُصدره النواة
   (نقطة الاستئناف والإيقاع) عبر `progress.ts`. */

type SessionViewProps = {
  courseName: string;
  courseSlug: string;
  chapterNo: number;
  chapterTitle: string;
  minutes: number;
  /** من أين تُجلب ملفات JSON وأين الصوت والصور — يقرّرها الخادم من `CONTENT_CDN_URL` */
  origins: ContentOrigins;
  minutesRemaining: number | null;
};

type Stage = "idle" | "opening" | "playing" | "coming-soon";

export function SessionView(props: SessionViewProps) {
  const { courseSlug, chapterNo, origins } = props;
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const locale = useLocale();
  const router = useRouter();
  const reduce = useReducedMotion();
  const portraitPhone = usePortraitPhone();

  const stored = useSyncExternalStore(
    subscribeExplanationLanguage,
    getExplanationLanguage,
    getServerExplanationLanguage,
  );
  /* الاختيار يبقى حتى إن حُجب التخزين؛ وبعد فتح الحصة لا يتغيّر (اتجاه المسرح يثبت معها). */
  const [picked, setPicked] = useState<ExplanationLanguage | null>(null);
  const [locked, setLocked] = useState<ExplanationLanguage | null>(null);
  const language = locked ?? picked ?? resolveExplanationLanguage(stored, locale);
  const chooseLanguage = (value: ExplanationLanguage) => {
    if (locked) return;
    setPicked(value);
    setExplanationLanguage(value);
  };

  const [stage, setStage] = useState<Stage>("idle");
  const [failed, setFailed] = useState(false);
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [playing, setPlaying] = useState<{ loaded: LoadedChapter; opened: OpenedSession; audio: HTMLAudioElement } | null>(null);
  /* عنصر الصوت يُنشأ ويُفتح في ضغطة الطالب (سياسة التشغيل التلقائي) ويبقى للحصة كلها */
  const audio = useRef<HTMLAudioElement | null>(null);

  const courseHref = `/c/${courseSlug}`;
  const exit = () => router.push(courseHref);

  /* الجلب قبل `POST /sessions`: فصل بلا `chapter.json` «قريبًا» ولا تُفتح له حصة */
  const open = async () => {
    if (stage !== "idle") return;
    setLocked(language);
    setFailed(false);
    setStage("opening");
    const element = (audio.current ??= new Audio());
    unlockAudio(element);
    try {
      const loaded = await loadChapterFiles(origins, courseSlug, chapterNo);
      const outcome = await openSession({ courseId: courseSlug, chapterNumber: chapterNo, language });
      if (outcome.kind === "opened") {
        setPlaying({ loaded, opened: outcome.session, audio: element });
        setStage("playing");
        return;
      }
      if (outcome.kind === "failed") throw new Error("Opening the session failed");
      /* رُفض بعد قراءة الصفحة (حدّ استُنفد أو لم يعد التسجيل قائمًا): تُعاد قراءتها فتعرض الحالة الصحيحة */
      setLocked(null);
      setStage("idle");
      router.refresh();
    } catch (error) {
      if (error instanceof ContentNotFoundError) {
        setStage("coming-soon");
        return;
      }
      console.error("Failed to open the session:", error);
      setLocked(null);
      setFailed(true);
      setStage("idle");
    }
  };

  /* فقاعة الدعم تبدأ عدّها حين لا يغطّيها تنبيه قلب الشاشة (رأسي على الجوال قبل الفتح) */
  const rotateNoticeShowing = stage === "idle" && !rotateDismissed && portraitPhone;
  const supportHint = useSupportHint(!rotateNoticeShowing);

  if (stage === "coming-soon") {
    return <SessionComingSoon courseName={props.courseName} courseSlug={courseSlug} chapterNo={chapterNo} chapterTitle={props.chapterTitle} />;
  }

  if (stage === "playing" && playing) {
    return (
      <Playing
        {...props}
        {...playing}
        language={language}
        supportHint={supportHint}
        onExit={exit}
      />
    );
  }

  const busy = stage === "opening";
  return (
    <Shell reduce={reduce}>
      <TopBar
        phase={busy ? "connecting" : "idle"}
        courseName={props.courseName}
        chapterNo={chapterNo}
        supportHint={supportHint}
        onExit={exit}
      />
      <RotateNotice open={!rotateDismissed} onDismiss={() => setRotateDismissed(true)} />
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto px-5 py-8 md:justify-center md:py-10">
        <p className="text-sm text-ink-2">{t("chapter", { number: number(chapterNo) })}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink md:text-4xl">{props.chapterTitle}</h1>
        {/* التلدة رمز لاتيني ملاصق لرقم — تُلَفّ بـdir="ltr" */}
        <p className="mt-4 text-ink-2">
          {t.rich("duration", {
            count: props.minutes,
            countLabel: number(props.minutes),
            estimate: (chunks) => <span dir="ltr">{chunks}</span>,
          })}
        </p>
        {props.minutesRemaining !== null ? <RemainingMinutes count={props.minutesRemaining} /> : null}
        <LanguageChoice value={language} onChange={chooseLanguage} />
        {failed ? <p role="alert" className="mt-6 leading-base text-ink-2">{t("connectionFailed")}</p> : null}
        <div className="mt-auto pt-8 md:mt-8">
          <button
            type="button"
            onClick={() => void open()}
            disabled={busy}
            aria-busy={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-pill bg-pressable px-8 font-semibold text-on-pressable disabled:opacity-60 md:w-auto"
          >
            {busy ? t("preparingExplanation") : failed ? t("retry") : t("open")}
          </button>
        </div>
      </main>
    </Shell>
  );
}

/** الحصة المفتوحة: المسرح والنواة والأزرار. تُنشأ النواة عند تركيب المسرح وتُتلف عند الخروج. */
function Playing({
  courseName,
  courseSlug,
  chapterNo,
  origins,
  loaded,
  opened,
  audio,
  language,
  supportHint,
  onExit,
}: SessionViewProps & {
  loaded: LoadedChapter;
  opened: OpenedSession;
  audio: HTMLAudioElement;
  language: ExplanationLanguage;
  supportHint: boolean;
  onExit: () => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const reduce = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const session = useRef<Session | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  const lang = sessionLang(language);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const s = startPlayback(loaded, {
      svg: element,
      audio,
      language,
      opened,
      origins,
      courseId: courseSlug,
      onEvent: createProgressWriter(courseSlug, chapterNo),
    });
    session.current = s;
    const off = s.subscribe(setSnapshot);
    s.greet().catch((error) => console.error("Failed to start the greeting:", error));
    return () => {
      off();
      s.dispose();
      session.current = null;
    };
  }, [loaded, opened, audio, language, origins, courseSlug, chapterNo]);

  const actions = useMemo<SessionActions>(() => {
    const run = (fn: (s: Session) => unknown) => {
      const s = session.current;
      if (!s) return;
      Promise.resolve(fn(s)).catch((error) => console.error("Session command failed:", error));
    };
    return {
      start: () => run((s) => s.start()),
      continue: () => run((s) => s.continue()),
      startOver: () => run((s) => s.startOver()),
      togglePause: () => run((s) => (s.snapshot().playback?.playing ? s.pause() : s.resume())),
      skip: () => run((s) => s.skip()),
      answerNumber: (value, text) => run((s) => s.answerNumber(value, text)),
      backToCourse: onExit,
    };
  }, [onExit]);

  /* ما يُقال في الشريط العلوي */
  let phase: Phase = "connecting";
  let detail: string | undefined;
  if (snapshot) {
    const p = snapshot.playback;
    if (snapshot.error) phase = "cut";
    else if (snapshot.loading) phase = "connecting";
    else if (p?.checkpoint?.awaiting) phase = "question";
    else if (p?.playing) phase = "live";
    else if (isPausable(snapshot)) phase = "paused";
    else phase = "idle";
    const topics = snapshot.manifest?.topics ?? [];
    const index = snapshot.topic ? topics.findIndex((topic) => topic.slug === snapshot.topic) : -1;
    if (index >= 0) detail = t("topicOf", { number: number(index + 1), total: number(topics.length) });
  }

  const sentence = snapshot?.playback?.sentence?.text ?? "";

  return (
    <Shell reduce={reduce}>
      <TopBar
        phase={phase}
        courseName={courseName}
        chapterNo={chapterNo}
        detail={detail}
        supportHint={supportHint}
        onExit={onExit}
      />
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-2 py-2 md:px-4">
          {/* الصندوق بنسبة المسرح بالضبط (1000 × 560): النقر يُحسب من حدّه، فلا تجاوز بلا حشو */}
          <svg
            ref={svg}
            role="img"
            aria-label={t("stageLabel")}
            onClick={(event) => session.current?.handleTap(event.clientX, event.clientY)}
            className="block aspect-[1000/560] w-[min(100%,calc((100dvh-14rem)*1.7857))] rounded-lg border border-line"
          />
          {/* النصّ المنطوق: لا سطر قبل نطقه (النمط ٢) */}
          <p
            lang={lang}
            dir={lang === "ar" ? "rtl" : "ltr"}
            className="min-h-[3.5rem] w-[min(100%,calc((100dvh-14rem)*1.7857))] text-center leading-base text-ink-2"
          >
            {sentence}
          </p>
        </div>
        {snapshot ? <SessionControls snapshot={snapshot} lang={lang} actions={actions} /> : null}
      </main>
    </Shell>
  );
}
