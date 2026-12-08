"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Session, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import { useRouter } from "@/i18n/navigation";
import { readSessionAllowance } from "@/lib/allowance/client";
import { reachedAllowanceQuota, type UsedUpQuota } from "@/lib/allowance/presentation";
import { isPoisonedChunk, needsPageReload } from "@/lib/session/chapter-files";
import { ContentNotFoundError, type ContentOrigins } from "@/lib/session/content";
import { dataSaverOn, whenIdle } from "@/lib/session/idle";
import { reloadPage } from "@/lib/session/reload-page";
import { openSession, type OpenedSession } from "@/lib/session/open-session";
import { createProgressWriter } from "@/lib/session/progress";
import { clipProgress, createProgressFeed, isSpeaking, offersContinue, sameScreen } from "@/lib/session/screen-snapshot";
import { explainTarget } from "@/lib/session/slides";
import { createAckPlayer } from "@/lib/session/ack-clip";
import { createAskFlow, type AskFlow } from "@/lib/session/ask-flow";
import { loadRoomContract } from "@/lib/session/room-contract";
import { callTutor } from "@/lib/session/tutor-dispatch";
import { createTutorLink, type TutorLink } from "@/lib/session/tutor-link";
import { acquireLivekitMic, connectLivekitRoom, createAgentAudio } from "@/lib/session/tutor-room";
import { timeoutSignal } from "@/lib/session/timeouts";
import { useSessionTime } from "@/lib/session/use-session-time";
import {
  getExplanationLanguage,
  getServerExplanationLanguage,
  resolveExplanationLanguage,
  sessionLang,
  setExplanationLanguage,
  subscribeExplanationLanguage,
  type ExplanationLanguage,
} from "./explanation-language";
import { AskComposer, AskStatus, AskTranscript, useAskState, useLiveAnswersLeft } from "./ask-chat";
import { EndSessionDialog } from "./end-session-dialog";
import { createPlayback, loadChapterFiles, releasePlayback, startPlayback, warmChapterFiles, type LoadedChapter, type Playback } from "./play-session";
import { RemainingMinutes } from "./remaining-minutes";
import type { SessionActions, SessionTools } from "./session-controls";
import { LanguageChoice } from "./session-parts";
import type { SessionScreen } from "./session-screen";
import { SessionLayout } from "./session-layout";
import { SessionTour } from "./session-tour";
import { SessionComingSoon, SessionShell as Shell, SessionUsedUp } from "./session-start";
import type { SlidesExplain } from "./slides-pdf";
import { createStageSvg } from "./stage-frame";
import { TopBar } from "./top-bar";
import { useLessonTopics, type OutlineSource } from "./use-lesson-topics";
import { useRecoverOnReturn } from "./use-recover-on-return";
import { useReducedMotion } from "./use-reduced-motion";
import { phaseOf, useChatPanel, useOutlineState, useSlidesState, useStageHandlers } from "./use-session-panels";
import { useArrangement } from "./use-session-layout";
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
  /** من أين تُجلب ملفات JSON وأين الصوت والصور — يقرّرها الخادم من `CONTENT_CDN_URL` */
  origins: ContentOrigins;
  minutesRemaining: number | null;
};

type Stage = "idle" | "opening" | "playing" | "coming-soon" | "used-up";

export function SessionView(props: SessionViewProps) {
  const { courseSlug, chapterNo, origins } = props;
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


/** الحصة المفتوحة: النواة والمسرح وحالة الشاشة كلها في نموذج واحد (`SessionScreen`)، ثم `SessionLayout` يرتّبه بحسب الشاشة
    (`useArrangement`). تُنشأ النواة عند التركيب وتُتلف عند الخروج، ولا يُعيد إنشاءها تبدّل الترتيب. */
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
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const reduce = useReducedMotion();
  /* السبورة بملء الشاشة: الجوال مقلوبًا أفقيًا، أو بزرّها في أي ترتيب (`useFullBoard` في `session-layout.tsx`) */
  const [boardExpanded, setBoardExpanded] = useState(false);
  const media = useArrangement();
  const arrangement = boardExpanded ? "board" : media;
  const wide = arrangement === "wide";
  /* عنصر المسرح ينشأ مرة واحدة للحصة ويُوضع في إطاره (`StageFrame`) */
  const [svg] = useState(createStageSvg);
  /* موضع المقطع لخطّ التقدّم: يتبع كل إطار خارج React */
  const [progress] = useState(createProgressFeed);
  const view = useRef<HTMLElement>(null);
  const chatPanel = useRef<HTMLElement>(null);
  const session = useRef<Session | null>(null);
  /* مسرح الصفحة الحيّ: يُسأل `tapAt` لمؤشّر اليد فوق الأجزاء القابلة للنقر */
  const engine = useRef<StageEngine | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  /* تُنشأ النواة من جديد في مكانها بعد فشل (بلا `POST /sessions` ثانية) من حيث بلغت لا من نقطة الفتح */
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<Pick<OpenedSession, "pace" | "resume" | "liveAnswers">>({
    pace: opened.pace,
    resume: opened.resume,
    liveAnswers: opened.liveAnswers,
  });
  /* «اسأل»: رابط المدرّس والإطار الذي يربطه بالنواة؛ يُنشآن مع النواة ويُتلفان معها */
  const [ask, setAsk] = useState<{ flow: AskFlow; link: TutorLink } | null>(null);
  const askState = useAskState(ask?.flow ?? null);
  const liveAnswersLeft = useLiveAnswersLeft(snapshot, askState.blocked !== null);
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
  const onExit = useCallback(() => {
    /* خروج والنواة تنهي الحصة بـ`time-up`: حدث `end` يضيع مع الفكّ، فتُحفظ نقطة الاستئناف الحالية هنا */
    const resume = latest.current.resume;
    if (resume && session.current?.snapshot().secondsLeft === 0) write({ type: "resume-point", resume });
    time.leave();
    leaveCourse();
  }, [time, write, leaveCourse]);
  const lang = sessionLang(language);
  const { json: jsonOrigin, media: mediaOrigin } = origins;
  const sessionId = opened.sessionId;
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

  /* تعتمد على قيم أولية لا على كائن `origins`: إعادة رسم الصفحة (`router.refresh()`) لا تُتلف جلسة جارية ولا تعيد التحية.
     الـsvg في الصفحة هنا: الإطار أدخله في أثر التخطيط قبل هذا الأثر */
  useEffect(() => {
    const s = startPlayback(loaded, {
      svg,
      clock: playback.clock,
      language,
      opened: latest.current,
      origins: { json: jsonOrigin, media: mediaOrigin },
      courseId: courseSlug,
      onStage: (made) => {
        engine.current = made;
      },
      onEvent: (event) => {
        if (event.type === "resume-point") latest.current = { ...latest.current, resume: event.resume };
        else if (event.type === "pace") latest.current = { ...latest.current, pace: event.pace };
        else if (event.type === "confirm-end") {
          /* من كان عليه التركيز حين فُتحت النافذة يعود إليه التركيز حين تُغلق */
          if (!confirmOpener.current) confirmOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setConfirmingEnd(true);
        }
        write(event);
        time.handleEvent(event);
      },
    });
    session.current = s;
    const unbind = time.bind(s);
    /* مقطع عام لم يُحمَّل (تأكيد وتيرة أو «لا أقدر» ناقص في أصوات الدرس): ليس فشل جلسة. الأمر تمّ والشرح عاد إلى مكانه؛
       لا شريط انقطاع ولا إعادة، والسطر في المحادثة يقول ما حدث. يُسجَّل للمطوّر فقط */
    let warnedClip: unknown = null;
    /* النواة تُصدر لقطة مع كل إطار ما دام الصوت يُسمع: خطّ التقدّم يتبعها كلها، والشاشة لا تُعاد إلا حين يتغيّر ما يُرى */
    let shown: SessionSnapshot | null = null;
    const off = s.subscribe((snap) => {
      progress.set(clipProgress(snap));
      if (!shown || !sameScreen(shown, snap)) {
        shown = snap;
        setSnapshot(snap);
      }
      const failed = snap.playback?.clipError ?? null;
      if (failed && failed !== warnedClip) console.warn(`The voice has no usable "${failed.clip}" clip:`, failed.message);
      warnedClip = failed;
    });
    s.greet().catch((error) => console.error("Failed to start the greeting:", error));

    /* المدرّس يُنادى بالنيّة لا بالفتح: الرابط ساكن حتى يركّز الطالب صندوق الكتابة أو يرسل */
    const link = createTutorLink({
      dispatch: async () => {
        const outcome = await callTutor(sessionId, language);
        if (outcome.kind === "signed-out") signInRef.current();
        return outcome;
      },
      connect: connectLivekitRoom,
      prepareAudio: createAgentAudio,
      acquireMic: acquireLivekitMic,
    });
    const ack = createAckPlayer({
      urlFor: (n) => {
        const voice = s.snapshot().manifest?.voice_key;
        return voice ? loaded.loader.audioUrl("storage", `voices/${voice}/${lang}/ack-${n}.mp3`) : null;
      },
    });
    let flow: AskFlow | null = null;
    let cancelled = false;
    loadRoomContract().then(
      (contract) => {
        if (cancelled) return;
        flow = createAskFlow({
          session: s, link, contract, ack, lang, explainThis: { get ar() { return explain.current.ar; }, get en() { return explain.current.en; } },
          /* عنوان هدف القفزة لسطر المحادثة: الدرس من `chapter.json`، والموضوع من قائمة الدرس الجاري إن كان هو الهدف */
          placeOf: (lesson, topic) => {
            const snap = s.snapshot();
            if (topic && snap.lesson === lesson) {
              const found = snap.manifest?.topics.find((x) => x.slug === topic);
              if (found) return found.title[lang];
            }
            return loaded.chapter.lessons.find((l) => l.slug === lesson)?.title[lang] ?? null;
          },
        });
        setAsk({ flow, link });
      },
      (error) => console.error("Failed to load the room contract:", error),
    );
    return () => {
      cancelled = true;
      engine.current = null;
      setConfirmingEnd(false);
      flow?.dispose();
      link.close();
      setAsk(null);
      off();
      unbind();
      s.dispose();
      session.current = null;
    };
  }, [svg, progress, loaded, playback, language, lang, jsonOrigin, mediaOrigin, courseSlug, chapterNo, write, time, attempt, sessionId]);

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
      retry: () => {
        setSnapshot(null);
        setAttempt((n) => n + 1);
      },
      backToCourse: onExit,
    };
  }, [onExit]);

  /* شريط الانقطاع يضغط «حاول مرة ثانية» وحده حين تعود الشبكة (`online`) أو يعود التبويب ظاهرًا، مرة لكل عودة، إلا والطالب في نقاش (`discussion`، وفيه
     الإجابة الحيّة): لا يُقطع الجواب بإعادة بناء النواة */
  useRecoverOnReturn(snapshot?.error != null, actions.retry, snapshot?.discussion != null);

  /* فهرس الفصل: دروسه من `chapter.json`، ومواضيع غير الجاري من `lesson.json` بالمحمِّل نفسه الذي تقرأ به النواة */
  const outlineSource = useMemo<OutlineSource>(() => ({
    chapter: loaded.chapter,
    loadLesson: (lesson) => loaded.player.loadLesson(loaded.player.releaseLoader(loaded.loader, lesson.slug, lesson.release)),
  }), [loaded]);

  const phase = phaseOf(snapshot);
  const awaiting = snapshot?.playback?.checkpoint?.awaiting === true;

  /* جولة أول حصة: حين يظهر الشريط بما فيه «اسأل» (بعد بدء التحية، وقبل خطأ أو نهاية) */
  const tourReady = snapshot !== null && ask !== null && !snapshot.error && !snapshot.loading && snapshot.ended === null && snapshot.phase !== "time-up";

  const chat = useChatPanel(ask?.flow ?? null, askState, snapshot, chatPanel);

  /* لا مكان للسلايدات بجانب السبورة بملء الشاشة، وعلى `compact` يأخذ لوح الإجابة مكانها */
  const slides = useSlidesState(snapshot, { jsonOrigin, courseSlug, chapterNo }, arrangement === "board" || (arrangement === "compact" && awaiting));

  const navigable = snapshot !== null && !snapshot.error && snapshot.ended === null && snapshot.phase !== "time-up";
  const outline = useOutlineState(arrangement, snapshot, navigable, actions, session);

  const tools: SessionTools = {
    chat: chat.shown,
    onChat: chat.toggle,
    slides: slides.open,
    onSlides: slides.toggle,
    onOutline: navigable ? outline.toggle : undefined,
  };

  /* إنهاء الحصة من الشريط العلوي: نافذة التأكيد، والتركيز يعود إلى زرّ الشريط حين تُغلق. بعد أن انتهت الحصة (وقت أو خمول) لا شيء
     يُؤكَّد فيُترك الشاشة مباشرة */
  const over = snapshot !== null && (snapshot.ended !== null || snapshot.phase === "time-up");
  const requestExit = (opener: HTMLElement) => {
    if (over) {
      onExit();
      return;
    }
    confirmOpener.current = opener;
    setConfirmingEnd(true);
  };

  const stage = useStageHandlers(svg, engine, session, !(askState.blocked && !awaiting));

  /* مواضيع دروس الفصل مرة واحدة للفهرس وللسلايدات («اشرح السلايد» يبحث فيها عن أول موضوع يشرح السلايد): تُجلب حين يُفتح الفهرس
     أو يُعرض سلايد، وعلى `wide` مع الحصة (شرائح عمود الفهرس) */
  const slide = slides.slide;
  const topics = useLessonTopics(outlineSource, outline.open || (slides.shown && slide !== null) || (wide && navigable), snapshot?.manifest ?? null);
  const playingLesson = snapshot?.lesson ?? null;
  const playingTopic = snapshot?.topic ?? null;
  const jump = outline.actions.jump;
  /* «اشرح السلايد» قفزة كقفزة الفهرس: بلا «ارجع لمكانك»، ورفض النواة تقوله الشريط كما هناك */
  const slidesExplain = useMemo<SlidesExplain | undefined>(
    () =>
      slide
        ? {
            targetFor: (page) =>
              explainTarget({
                lessons: outlineSource.chapter.lessons,
                topicsOf: topics.topicsOf,
                slide: { file: slide.file, page },
                playing: playingLesson === null ? null : { lesson: playingLesson, topic: playingTopic },
                lang,
              }),
            onExplain: ({ lesson, topic }) => jump({ lesson, topic }),
          }
        : undefined,
    [slide, outlineSource, topics.topicsOf, playingLesson, playingTopic, lang, jump],
  );

  /* موضع الطالب وعنوان الموضوع (`h1` الشاشة الوحيد) من اللقطة؛ وصفحات الموضوع من الملف المعروض لشريط المصغّرات */
  const manifestTopics = snapshot?.manifest?.topics ?? [];
  const topicIndex = snapshot?.topic ? manifestTopics.findIndex((x) => x.slug === snapshot.topic) : -1;
  const topicEntry = topicIndex >= 0 ? manifestTopics[topicIndex] : null;
  const lessonIndex = snapshot ? loaded.chapter.lessons.findIndex((x) => x.slug === snapshot.lesson) : -1;
  const kicker =
    lessonIndex < 0
      ? t("chapter", { number: number(chapterNo) })
      : topicEntry
        ? t("lessonTopicOf", { lesson: number(lessonIndex + 1), number: number(topicIndex + 1), total: number(manifestTopics.length) })
        : t("lessonN", { number: number(lessonIndex + 1) });
  const topicPages = useMemo(
    () => (slide && topicEntry ? (topicEntry.slides ?? []).filter((range) => range.file === slide.file).flatMap((range) => range.pages) : []),
    [slide, topicEntry],
  );
  /* على `wide` المحادثة تأخذ العمود والسلايدات بطاقة صغيرة تحتها، إلا إن طلب الطالب السلايدات فتُطوى المحادثة إلى رأسها. «كمّل»
     النقاش في اللوح المفتوح (لا يتكرّر الكهرماني في الشريط)، إلا مطويًّا فيبقى في الشريط */
  const chatCollapsed = wide && chat.shown && slides.shown && chat.slidesFirst;
  const continueInChat = !chatCollapsed && chat.shown && snapshot !== null && offersContinue(snapshot) && !snapshot.ended;
  const askStatus = ask ? <AskStatus flow={ask.flow} link={ask.link} /> : null;

  const screen: SessionScreen = {
    arrangement,
    courseName,
    chapterNo,
    snapshot,
    lang,
    phase,
    heading: { kicker, title: topicEntry?.title[lang] ?? snapshot?.manifest?.title[lang] ?? chapterTitle },
    caption: snapshot?.playback?.sentence?.text ?? "",
    stage,
    progress,
    secondsLeft: over ? null : (snapshot?.secondsLeft ?? opened.secondsLeft),
    over,
    supportHint,
    requestExit,
    leave: onExit,
    controls: snapshot
      ? {
          snapshot,
          lang,
          actions,
          tools,
          phase,
          continueInChat,
          jumpFailed: outline.jumpFailed,
          ask: ask ? { blocked: askState.blocked !== null, recording: chat.voiceBusy, status: askStatus } : undefined,
        }
      : null,
    stageHint: ask !== null && askState.blocked === null && !chat.shown && snapshot !== null && (snapshot.phase === "topic" || snapshot.phase === "intro"),
    askStatus,
    chat: {
      shown: chat.shown,
      leftText: liveAnswersLeft,
      close: chat.close,
      continueHere: continueInChat,
      recording: chat.voiceBusy,
      onContinue: () => {
        chat.continued();
        actions.continue();
      },
      collapsed: chatCollapsed,
      expand: chat.expand,
      transcript: (className) => <AskTranscript turns={askState.turns} lang={lang} onRetry={(turn) => ask?.flow.retry(turn)} className={className} />,
      composer:
        ask && snapshot && !snapshot.ended ? (
          <AskComposer flow={ask.flow} snapshot={snapshot} text={chat.draft} onText={chat.setDraft} />
        ) : null,
    },
    slides: {
      shown: slides.shown,
      slide,
      url: slides.url,
      explain: slidesExplain,
      pages: topicPages,
      hide: slides.hide,
      showAll: chat.showSlides,
      card: chat.shown && !chat.slidesFirst,
    },
    outline:
      snapshot && navigable
        ? {
            open: outline.open,
            setOpen: outline.setOpen,
            openFrom: outline.openFrom,
            opener: outline.opener,
            source: outlineSource,
            actions: outline.actions,
            topics,
            live: phase === "live",
            nowLabel: phase === "live" || phase === "paused" || phase === "question" ? t(`phase.${phase}`) : t("Slides.now"),
          }
        : null,
    board: { expanded: boardExpanded, setExpanded: setBoardExpanded },
  };

  return (
    <Shell reduce={reduce} style={stageRatio} board={arrangement === "board"}>
      <SessionLayout screen={screen} view={view} chatPanel={chatPanel} />
      {/* منطقة الإعلان الدائمة: مرسومة طوال الحصة خارج اللوح، فيُعلَن كل سطر جديد ولو انفتح اللوح معه أو كان مطويًّا */}
      <AskTranscript turns={askState.turns} lang={lang} announce />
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

