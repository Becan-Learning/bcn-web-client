"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Session, SessionEvent } from "@becan/player";
import { useRouter } from "@/i18n/navigation";
import { readSessionAllowance } from "@/lib/allowance/client";
import { reachedAllowanceQuota, type UsedUpQuota } from "@/lib/allowance/presentation";
import { isPoisonedChunk, needsPageReload } from "@/lib/session/chapter-files";
import { ContentNotFoundError, type ContentOrigins } from "@/lib/session/content";
import { dataSaverOn, whenIdle } from "@/lib/session/idle";
import { reloadPage } from "@/lib/session/reload-page";
import { openSession, type OpenedSession } from "@/lib/session/open-session";
import { createProgressWriter } from "@/lib/session/progress";
import { createProgressFeed, isSpeaking } from "@/lib/session/screen-snapshot";
import { timeoutSignal } from "@/lib/session/timeouts";
import { useSessionTime } from "@/lib/session/use-session-time";
import {
  getExplanationLanguage,
  getServerExplanationLanguage,
  resolveExplanationLanguage,
  type AvailableLanguages,
  sessionLang,
  setExplanationLanguage,
  subscribeExplanationLanguage,
  type ExplanationLanguage,
} from "./explanation-language";
import { AskTranscript } from "./ask-chat";
import { EndSessionDialog } from "./end-session-dialog";
import { LanguageChoice } from "./language-choice";
import { createPlayback, loadChapterFiles, releasePlayback, warmChapterFiles, type LoadedChapter, type Playback } from "./play-session";
import { RemainingMinutes } from "./remaining-minutes";
import type { SessionActions } from "./session-controls";
import { SessionLayout } from "./session-layout";
import { SessionTour } from "./session-tour";
import { SessionComingSoon, SessionShell as Shell, SessionUsedUp } from "./session-start";
import { createStageSvg } from "./stage-frame";
import { TopBar } from "./top-bar";
import { useRecoverOnReturn } from "./use-recover-on-return";
import { useReducedMotion } from "./use-reduced-motion";
import { useSessionCore } from "./use-session-core";
import { useArrangement } from "./use-session-layout";
import { useSessionScreen } from "./use-session-screen";
import { useSupportHint } from "./use-support-hint";

/* شاشة الجلسة على نواة الجلسة (bcn-stage): تُفتح الحصة بـ`POST /sessions` ثم تُشغَّل الفصل
   من التحية إلى نهايته. الصوت من الشبكة على ساعة الصوت، والمسرح يرسمه المحرّك، وسؤال الفهم يُدار على الجهاز.
   لا غرفة في الشرح نفسه: غرفة LiveKit تُفتح فقط حين يُظهر الطالب نيّة السؤال (تركيز صندوق الكتابة أو الإرسال، ADR 0003)
   ويأتي المدرّس إليها ويغادرها خاملًا (`tutor-link.ts`، `ask-flow.ts`). التطبيق يقدّم الأزرار فقط ويحفظ ما تُصدره النواة
   (نقطة الاستئناف والإيقاع) عبر `progress.ts`. */

type SessionViewProps = {
  /** حساب الطالب: مفتاح «رأى جولة أول حصة» على هذا الجهاز */
  accountId: string;
  courseName: string;
  courseSlug: string;
  chapterNo: number;
  chapterTitle: string;
  minutes: number;
  /** لغات شرح الفصل المتاحة (إتاحته، ADR 0019): لغة واحدة فلا اختيار ولا يُقرأ المحفوظ، ولغتان فالاختيار والمحفوظ كما كانا */
  languages: AvailableLanguages;
  /** من أين تُجلب ملفات JSON وأين الصوت والصور — يقرّرها الخادم من `CONTENT_CDN_URL` */
  origins: ContentOrigins;
  minutesRemaining: number | null;
};

type Stage = "idle" | "opening" | "playing" | "coming-soon" | "used-up";

export function SessionView(props: SessionViewProps) {
  const { courseSlug, chapterNo, origins, languages } = props;
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const locale = useLocale();
  const router = useRouter();
  const reduce = useReducedMotion();

  const stored = useSyncExternalStore(
    subscribeExplanationLanguage,
    getExplanationLanguage,
    getServerExplanationLanguage,
  );
  /* الاختيار يبقى حتى إن حُجب التخزين؛ وبعد فتح الحصة لا يتغيّر (اتجاه المسرح يثبت معها). المحفوظ لا يُكتب هنا إلا باختيار الطالب
     نفسه: لغة وحيدة تُفرض على هذا الفصل ولا تمسّ المحفوظ. */
  const [picked, setPicked] = useState<ExplanationLanguage | null>(null);
  const [locked, setLocked] = useState<ExplanationLanguage | null>(null);
  const language = locked ?? (picked && languages.includes(picked) ? picked : resolveExplanationLanguage(stored, locale, languages));
  const chooseLanguage = (value: ExplanationLanguage) => {
    if (locked) return;
    setPicked(value);
    setExplanationLanguage(value);
  };

  const [stage, setStage] = useState<Stage>("idle");
  const [failed, setFailed] = useState(false);
  const [quota, setQuota] = useState<UsedUpQuota | null>(null);
  const [playing, setPlaying] = useState<{ loaded: LoadedChapter; opened: OpenedSession; playback: Playback } | null>(null);
  /* عنصر الصوت وساعته يُنشآن مرة واحدة في ضغطة الطالب (سياسة التشغيل التلقائي) ويبقيان للحصة كلها، فلا تتراكم
     ساعات ميتة مهما أُعيد إنشاء الجلسة فوقهما */
  const media = useRef<Playback | null>(null);
  useEffect(() => () => {
    if (media.current) releasePlayback(media.current);
  }, []);

  const courseHref = `/c/${courseSlug}`;
  const exit = useCallback(() => router.push(courseHref), [router, courseHref]);

  /* الشاشة تُركَّب هنا والفتح ممكن (البوابات في الصفحة؛ «قريبًا» والاستنفاد وتسجيل الدخول لا تُركّبها): تُسخَّن وحدة المسرح وخطوطها و`chapter.json`
     وقت الفراغ فيجدها الضغط جاهزة أو في الطريق. لا `POST /sessions` هنا (يفتح حصة ويبدأ عدّاد المنحة): مكانه بعد الضغط. لا تسخين بعد بدء
     الفتح، ولا مع توفير البيانات. أصول الشبكة والفصل قيم أولية فلا يعيد `router.refresh()` الجدولة. */
  const openStarted = useRef(false);
  const { json: jsonOrigin, media: mediaOrigin } = origins;
  useEffect(() => {
    if (dataSaverOn()) return;
    return whenIdle(() => {
      if (!openStarted.current) warmChapterFiles({ json: jsonOrigin, media: mediaOrigin }, courseSlug, chapterNo);
    });
  }, [jsonOrigin, mediaOrigin, courseSlug, chapterNo]);

  /* فشلٌ لا يشفى بمحاولة في الصفحة نفسها (`needsPageReload`) ولم يُعَد تحميل الصفحة عنده لأن المتصفح بلا اتصال، أو علقت وحدة المسرح مرتين متتاليتين:
     الضغطة التالية تعيد تحميل الصفحة، وهذا آمن لأنه قبل `POST /sessions`. بلا اتصال لا: الصفحة لن تعود، فتجرّب المحاولة هنا */
  const reloadOnRetry = useRef(false);

  /* الجلب قبل `POST /sessions`: فصل بلا `chapter.json` «قريبًا» ولا تُفتح له حصة */
  const open = async () => {
    if (stage !== "idle") return;
    if (reloadOnRetry.current && navigator.onLine !== false) {
      reloadPage();
      return;
    }
    reloadOnRetry.current = false;
    openStarted.current = true;
    setLocked(language);
    setFailed(false);
    setStage("opening");
    const playback = (media.current ??= createPlayback());
    try {
      const loaded = await loadChapterFiles(origins, courseSlug, chapterNo);
      const outcome = await openSession({ courseId: courseSlug, chapterNumber: chapterNo, language });
      if (outcome.kind === "opened") {
        setPlaying({ loaded, opened: outcome.session, playback });
        setStage("playing");
        return;
      }
      if (outcome.kind === "failed") throw new Error("Opening the session failed");
      setLocked(null);
      if (outcome.kind === "language-not-available") {
        /* إتاحة الصفحة قديمة (ADR 0019): لا حصة فُتحت، والمحاولة التالية تعيد تحميل الصفحة فتقرأ الإتاحة الجارية (لغة وحيدة أو «قريبًا»)
           بدل أن تعيد الطلب نفسه فتُرفض ثانيةً */
        reloadOnRetry.current = true;
        setFailed(true);
        setStage("idle");
        return;
      }
      if (outcome.kind === "signed-out") {
        router.push(`/sign-in?${new URLSearchParams({ next: `/session/${courseSlug}/${chapterNo}` })}`);
        setStage("idle");
        return;
      }
      if (outcome.kind === "used-up") {
        /* الخادم قد يرفض (مثلًا بحدّ أدنى للبدء) والصفحة رأت البدء متاحًا: الحالة تُعرض من الناتج نفسه بأرقام الاستخدام الحالية */
        const allowance = await readSessionAllowance(timeoutSignal("allowanceRead"));
        if (!allowance) throw new Error("Allowance unreadable after a used-up refusal");
        setQuota(reachedAllowanceQuota(allowance));
        setStage("used-up");
        return;
      }
      /* غير مسجَّل أو لم يعد الفصل منشورًا: تُعاد قراءة الصفحة فتحوّل أو تردّ 404 */
      setStage("idle");
      router.refresh();
    } catch (error) {
      if (error instanceof ContentNotFoundError) {
        setStage("coming-soon");
        return;
      }
      console.error("Failed to open the session:", error);
      /* قطعة رفضها وقت التشغيل لا تُفتح بغير تحميل الصفحة (فشل التسخين قبل الضغط أو فشل الآن): الضغطة نفسها تعيد التحميل بدل «جرّب مرة ثانية»
         التي تنتظر ضغطة أخرى. لا حلقة: لا شيء بعد التحميل يفتح بلا ضغطة، فوراء كل إعادة تحميل ضغطة. وتبقى الشاشة «جارٍ التحضير» حتى يبدأ
         التحميل. **لا يُكمَل الفتح وحده بعد التحميل** (عَلَم في `sessionStorage` مثلًا): ضغطة الطالب هي ما يفتح عنصر الصوت للتشغيل (سفاري يشترط
         لمسة)، وفتحٌ بلا لمسة يبدأ عدّاد المنحة بصوت قد لا يُشغَّل. */
      if (isPoisonedChunk(error) && navigator.onLine !== false) {
        reloadPage();
        return;
      }
      reloadOnRetry.current = needsPageReload(error);
      setLocked(null);
      setFailed(true);
      setStage("idle");
    }
  };

  const supportHint = useSupportHint();

  if (stage === "coming-soon") {
    return <SessionComingSoon courseName={props.courseName} courseSlug={courseSlug} chapterNo={chapterNo} chapterTitle={props.chapterTitle} />;
  }

  if (stage === "used-up" && quota) {
    return <SessionUsedUp courseName={props.courseName} courseSlug={courseSlug} chapterNo={chapterNo} chapterTitle={props.chapterTitle} quota={quota} />;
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
        {languages.length > 1 ? <LanguageChoice value={language} languages={languages} onChange={chooseLanguage} /> : null}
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


/** الحصة المفتوحة: النواة (`useSessionCore`) والمسرح وحالة الشاشة كلها في نموذج واحد (`useSessionScreen`)، ثم `SessionLayout`
    يرتّبه بحسب الشاشة (`useArrangement`). تُنشأ النواة عند التركيب وتُتلف عند الخروج، ولا يُعيد إنشاءها تبدّل الترتيب. */
function Playing({
  accountId,
  courseName,
  chapterTitle,
  courseSlug,
  chapterNo,
  origins,
  loaded,
  opened,
  playback,
  language,
  supportHint,
  onExit: leaveCourse,
}: SessionViewProps & {
  loaded: LoadedChapter;
  opened: OpenedSession;
  playback: Playback;
  language: ExplanationLanguage;
  supportHint: boolean;
  onExit: () => void;
}) {
  const t = useTranslations("Session");
  const reduce = useReducedMotion();
  /* السبورة بملء الشاشة: الجوال مقلوبًا أفقيًا، أو بزرّها في أي ترتيب (`useFullBoard` في `session-layout.tsx`) */
  const [boardExpanded, setBoardExpanded] = useState(false);
  const media = useArrangement();
  const arrangement = boardExpanded ? "board" : media;
  /* عنصر المسرح ينشأ مرة واحدة للحصة ويُوضع في إطاره (`StageFrame`) */
  const [svg] = useState(createStageSvg);
  /* موضع المقطع لخطّ التقدّم: يتبع كل إطار خارج React */
  const [progress] = useState(createProgressFeed);
  const view = useRef<HTMLElement>(null);
  const chatPanel = useRef<HTMLElement>(null);
  /* «أنهِ الحصة؟» (W7): المدرّس سمع أمر الإنهاء والنواة تسأل الشاشة (`confirm-end`)؛ لا شيء يتغيّر حتى يؤكّد الطالب */
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const confirmOpener = useRef<HTMLElement | null>(null);
  const [write] = useState(() => createProgressWriter(courseSlug, chapterNo));
  /* زمن الحصة (W3): نبضة كل 30 ثانية ونهاية الحصة؛ خروج الطالب بأي زرّ يرسل نبضته الأخيرة ثم `end` */
  const router = useRouter();
  const signIn = useCallback(
    () => router.push(`/sign-in?${new URLSearchParams({ next: `/session/${courseSlug}/${chapterNo}` })}`),
    [router, courseSlug, chapterNo],
  );
  const time = useSessionTime(opened.sessionId, { onSignedOut: signIn });
  /* سؤال السلايد بلا كلمات بلغة الحصة لا بلغة الواجهة: النصّان من الرسائل، والاختيار بلغة الحصة */
  const explain = useRef({ ar: t("ask.explainThis.ar"), en: t("ask.explainThis.en") });
  /* `signIn` والنصّان يتبعان الموجّه واللغة: في مراجع لا في تبعيات الأثر، فلا تُبنى النواة من جديد لتغيّر هوية الدالة */
  const signInRef = useRef(signIn);
  useEffect(() => {
    explain.current = { ar: t("ask.explainThis.ar"), en: t("ask.explainThis.en") };
    signInRef.current = signIn;
  });

  /* نسبة المسرح من المحرّك نفسه (لا رقم ثابت هنا): الإطار يأخذها، وعرض المسرح في كل ترتيب يُحسب بها */
  const { STAGE_W, STAGE_H } = loaded.stage;
  const stageRatio = useMemo(
    () => ({ "--stage-ratio": `${STAGE_W} / ${STAGE_H}`, "--stage-aspect": String(STAGE_W / STAGE_H) }) as CSSProperties,
    [STAGE_W, STAGE_H],
  );

  /* ما تُصدره النواة: إلى الخادم (`write`) وإلى زمن الحصة، و`confirm-end` يفتح نافذة التأكيد. ثابتة الهوية للحصة كلها */
  const onCoreEvent = useCallback((event: SessionEvent) => {
    if (event.type === "confirm-end") {
      /* من كان عليه التركيز حين فُتحت النافذة يعود إليه التركيز حين تُغلق */
      if (!confirmOpener.current) confirmOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setConfirmingEnd(true);
    }
    write(event);
    time.handleEvent(event);
  }, [write, time]);
  const onCoreStopping = useCallback(() => setConfirmingEnd(false), []);
  const core = useSessionCore({
    loaded, playback, svg, progress, language, origins, courseSlug, chapterNo, opened, time,
    explainThis: explain, signIn: signInRef, onEvent: onCoreEvent, onStopping: onCoreStopping,
  });
  const { snapshot, session, resumeIfEnding } = core;

  const onExit = useCallback(() => {
    /* خروج والنواة تنهي الحصة بـ`time-up`: حدث `end` يضيع مع الفكّ، فتُحفظ نقطة الاستئناف الحالية هنا */
    const resume = resumeIfEnding();
    if (resume) write({ type: "resume-point", resume });
    time.leave();
    leaveCourse();
  }, [time, write, leaveCourse, resumeIfEnding]);

  const retry = core.retry;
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
      togglePause: () => run((s) => (isSpeaking(s.snapshot()) ? s.pause() : s.resume())),
      skip: () => run((s) => s.skip()),
      jump: async (to) => {
        const s = session.current;
        if (!s) return false;
        try {
          await s.jump(to);
          return true;
        } catch (error) {
          console.error("Session jump failed:", error);
          return false;
        }
      },
      back: () => run((s) => s.back()),
      setPace: (pace) => run((s) => s.setPace(pace)),
      restartTopic: () => run((s) => s.restartTopic()),
      answerChoice: (key) => run((s) => s.answerChoice(key)),
      answerNumber: (value, text) => run((s) => s.answerNumber(value, text)),
      retry,
      backToCourse: onExit,
    };
  }, [onExit, retry, session]);

  /* شريط الانقطاع يضغط «حاول مرة ثانية» وحده حين تعود الشبكة (`online`) أو يعود التبويب ظاهرًا، مرة لكل عودة، إلا والطالب في نقاش (`discussion`، وفيه
     الإجابة الحيّة): لا يُقطع الجواب بإعادة بناء النواة */
  useRecoverOnReturn(snapshot?.error != null, actions.retry, snapshot?.discussion != null);

  const lang = sessionLang(language);
  const { screen, tourReady } = useSessionScreen({
    course: { name: courseName, slug: courseSlug, chapterNo, chapterTitle, jsonOrigin: origins.json },
    loaded,
    secondsAtOpen: opened.secondsLeft,
    lang,
    supportHint,
    arrangement,
    board: { expanded: boardExpanded, setExpanded: setBoardExpanded },
    svg,
    progress,
    chatPanel,
    core,
    actions,
    confirmEnd: (opener) => {
      confirmOpener.current = opener;
      setConfirmingEnd(true);
    },
    leave: onExit,
  });

  return (
    <Shell reduce={reduce} style={stageRatio} board={arrangement === "board"}>
      <SessionLayout screen={screen} view={view} chatPanel={chatPanel} />
      {/* منطقة الإعلان الدائمة: مرسومة طوال الحصة خارج اللوح، فيُعلَن كل سطر جديد ولو انفتح اللوح معه أو كان مطويًّا */}
      <AskTranscript turns={core.askState.turns} lang={lang} announce />
      <SessionTour accountId={accountId} root={view} ready={tourReady} />
      <EndSessionDialog
        open={confirmingEnd && !snapshot?.ended}
        onCancel={() => setConfirmingEnd(false)}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          /* العنصر الذي كان عليه التركيز إن بقي، وإلا زرّ «وقّف» (زال مع تغيّر الشاشة) */
          const opener = confirmOpener.current;
          confirmOpener.current = null;
          const target = opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>("[data-session-pause]");
          target?.focus();
        }}
        onConfirm={() => {
          /* خروج الطالب نفسه: آخر نبضة ثم `end` بسبب `student` (`onExit`)؛ غرفة المدرّس تُغلق بتفكيك الشاشة */
          setConfirmingEnd(false);
          onExit();
        }}
      />
    </Shell>
  );
}
