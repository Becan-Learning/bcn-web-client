"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Session, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import { useRouter } from "@/i18n/navigation";
import { readSessionAllowance } from "@/lib/allowance/client";
import { reachedAllowanceQuota, type UsedUpQuota } from "@/lib/allowance/presentation";
import { ContentNotFoundError, type ContentOrigins } from "@/lib/session/content";
import { openSession, type OpenedSession } from "@/lib/session/open-session";
import { createProgressWriter } from "@/lib/session/progress";
import { shownSlide, slideFileUrl, type SlidePage } from "@/lib/session/slides";
import { CloseIcon } from "@/components/becan/icons";
import { createAckPlayer } from "@/lib/session/ack-clip";
import { createAskFlow, type AskFlow } from "@/lib/session/ask-flow";
import { loadRoomContract } from "@/lib/session/room-contract";
import { callTutor } from "@/lib/session/tutor-dispatch";
import { createTutorLink, type TutorLink } from "@/lib/session/tutor-link";
import { acquireLivekitMic, connectLivekitRoom, createAgentAudio } from "@/lib/session/tutor-room";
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
import { AskComposer, AskStatus, AskTranscript, isVoiceBusy, useAskState } from "./ask-chat";
import { EndSessionDialog } from "./end-session-dialog";
import { createPlayback, loadChapterFiles, releasePlayback, startPlayback, type LoadedChapter, type Playback } from "./play-session";
import { RemainingMinutes } from "./remaining-minutes";
import { SessionEnded, TimeLeftNote } from "./session-ended";
import { SessionTour } from "./session-tour";
import { SessionComingSoon, SessionShell as Shell, SessionUsedUp } from "./session-start";
import { isPausable, isSpeaking, SessionControls, type SessionActions, type SessionTools } from "./session-controls";
import { OutlineRail, OutlineSheet, OutlineTrack } from "./session-outline";
import { SlidesPane } from "./slides-pane";
import { useIsMobile } from "./use-is-mobile";
import { LanguageChoice, RotateNotice } from "./session-parts";
import { TopBar, type Phase } from "./top-bar";
import { useLandscapePhone } from "./use-landscape-phone";
import type { OutlineSource } from "./use-lesson-topics";
import { useReducedMotion } from "./use-reduced-motion";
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

/* عرض المسرح: أكبر ما يسعه صندوقه عرضًا، وارتفاعًا بعد النصّ المنطوق تحته (`--caption-h`: ثلاثة أسطر محجوزة دائمًا، وفجوة
   0.5rem). المسرح رأسي 2:3 (600 × 900، ADR 0015) فعرضه ثلثا ارتفاعه: على الجوال يحدّه العرض غالبًا، وعلى الأعرض يحدّه الارتفاع.
   جملة أطول من ثلاثة أسطر تُمرَّر داخل مكانها ولا تدفع المسرح فتقصّه */
const STAGE_WIDTH = "w-[min(100cqw,calc((100cqh-var(--caption-h)-0.5rem)*600/900))]";

export function SessionView(props: SessionViewProps) {
  const { courseSlug, chapterNo, origins } = props;
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const locale = useLocale();
  const router = useRouter();
  const reduce = useReducedMotion();
  const landscapePhone = useLandscapePhone();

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

  /* الجلب قبل `POST /sessions`: فصل بلا `chapter.json` «قريبًا» ولا تُفتح له حصة */
  const open = async () => {
    if (stage !== "idle") return;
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
        const allowance = await readSessionAllowance(AbortSignal.timeout(5_000));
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
      setLocked(null);
      setFailed(true);
      setStage("idle");
    }
  };

  /* فقاعة الدعم تبدأ عدّها حين لا يغطّيها تنبيه قلب الشاشة (جوال مقلوب على جنبه قبل الفتح) */
  const rotateNoticeShowing = stage === "idle" && !rotateDismissed && landscapePhone;
  const supportHint = useSupportHint(!rotateNoticeShowing);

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
  accountId,
  courseName,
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
  const svg = useRef<SVGSVGElement>(null);
  const view = useRef<HTMLElement>(null);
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
  /* سؤال الشريحة بلا كلمات بلغة الحصة لا بلغة الواجهة: النصّان من الرسائل، والاختيار بلغة الحصة */
  const explain = useRef({ ar: t("ask.explainThis.ar"), en: t("ask.explainThis.en") });
  /* `signIn` والنصّان يتبعان الموجّه واللغة: في مراجع لا في تبعيات الأثر، فلا تُبنى النواة من جديد لتغيّر هوية الدالة */
  const signInRef = useRef(signIn);
  useEffect(() => {
    explain.current = { ar: t("ask.explainThis.ar"), en: t("ask.explainThis.en") };
    signInRef.current = signIn;
  });

  /* تعتمد على قيم أولية لا على كائن `origins`: إعادة رسم الصفحة (`router.refresh()`) لا تُتلف جلسة جارية ولا تعيد التحية */
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const s = startPlayback(loaded, {
      svg: element,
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
    const off = s.subscribe((snap) => {
      setSnapshot(snap);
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
  }, [loaded, playback, language, lang, jsonOrigin, mediaOrigin, courseSlug, chapterNo, write, time, attempt, sessionId]);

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

  /* فهرس الفصل: دروسه من `chapter.json`، ومواضيع غير الجاري من `lesson.json` بالمحمِّل نفسه الذي تقرأ به النواة */
  const outline = useMemo<OutlineSource>(() => ({
    chapter: loaded.chapter,
    loadLesson: (lesson) => loaded.player.loadLesson(loaded.player.releaseLoader(loaded.loader, lesson.slug, lesson.release)),
  }), [loaded]);

  /* ما يُقال في الشريط العلوي */
  let phase: Phase = "connecting";
  let detail: string | undefined;
  if (snapshot) {
    const p = snapshot.playback;
    if (snapshot.error) phase = "cut";
    else if (snapshot.loading) phase = "connecting";
    else if (p?.checkpoint?.awaiting) phase = "question";
    else if (p && isSpeaking(snapshot)) phase = "live";
    else if (isPausable(snapshot)) phase = "paused";
    else phase = "idle";
    const topics = snapshot.manifest?.topics ?? [];
    const index = snapshot.topic ? topics.findIndex((topic) => topic.slug === snapshot.topic) : -1;
    if (index >= 0) detail = t("topicOf", { number: number(index + 1), total: number(topics.length) });
  }

  const sentence = snapshot?.playback?.sentence?.text ?? "";
  /* النقر على المسرح: اختيار إجابة في سؤال الفهم؛ وعلى أي جزء آخر النواة توقف الشرح وتفتح نقاشًا وتجعل الجزء شريحة
     (`snapshot.chip`) تُرسل مع السؤال. النقر وحده لا يُنادي المدرّس: النيّة تركيز صندوق الكتابة (ADR 0003). */
  /* جولة أول حصة: حين يظهر الشريط بما فيه «اسأل» (بعد بدء التحية، وقبل خطأ أو نهاية) */
  const tourReady = snapshot !== null && ask !== null && !snapshot.error && !snapshot.loading && snapshot.ended === null && snapshot.phase !== "time-up";

  /* لوح المحادثة (كلوح الشات القديم، يُفتح من «اسأل» في الشريط): ينفتح وحده حين ينقر الطالب جزءًا من المسرح أو يصل سطر
     جديد إلى المحادثة، ويُطوى وحده حين ينتهي النقاش. يقف بجانب المسرح لا فوقه: الإجابة الحيّة تُرسم على المسرح (W5). */
  const [chatOpen, setChatOpen] = useState(false);
  const chip = snapshot?.chip ?? null;
  const discussing = (snapshot?.discussion ?? null) !== null;
  const [seenAsk, setSeenAsk] = useState({ turns: 0, chip: null as typeof chip, discussing: false });
  if (askState.turns.length !== seenAsk.turns || chip !== seenAsk.chip || discussing !== seenAsk.discussing) {
    if (askState.turns.length > seenAsk.turns || (chip !== null && chip !== seenAsk.chip)) setChatOpen(true);
    else if ((seenAsk.discussing && !discussing) || (askState.turns.length === 0 && seenAsk.turns > 0)) setChatOpen(false);
    setSeenAsk({ turns: askState.turns.length, chip, discussing });
  }
  /* السؤال المنطوق يعيش في اللوح (مسجّله يحلّ محلّ صفّ الكتابة): ما دام مفتوحًا لا يُطوى اللوح من تحته */
  const voiceBusy = isVoiceBusy(askState);
  const chatShown = chatOpen || voiceBusy;
  const chatOpener = useRef<HTMLElement | null>(null);
  const chatPanelRef = useRef<HTMLElement>(null);
  const focusChat = useRef(false);
  useEffect(() => {
    /* فتح اللوح من «اسأل» نيّة سؤال: التركيز إلى صندوق الكتابة (وهو ما يوقف الشرح ويجهّز المدرّس)؛ وإن تعطّل الصندوق (سقف) إلى اللوح */
    if (chatShown && focusChat.current) {
      const input = chatPanelRef.current?.querySelector<HTMLElement>('[data-ask="input"]:not(:disabled)');
      (input ?? chatPanelRef.current)?.focus();
    }
    focusChat.current = false;
  }, [chatShown]);
  /* المسوّدة في الشاشة لا في الصندوق: تبقى إن أُغلق اللوح وفُتح */
  const [draft, setDraft] = useState("");
  /* إغلاق اللوح باليد (×، Escape، «اسأل»): الشريحة المحدّدة تُزال، فلا تُرسل وهي لا تُرى مع سؤال بالصوت لاحق، وسؤال منطوق مفتوح
     يُلغى لأن مسجّله يزول معه. والتركيز إلى من فتحه، وإلا (فُتح وحده بنقرة على المسرح) إلى «اسأل» في الشريط، وإلا «وقّف» */
  const closeChat = ({ refocus = true }: { refocus?: boolean } = {}) => {
    if (snapshot?.chip) ask?.flow.removeChip();
    if (voiceBusy) ask?.flow.cancelVoice();
    setChatOpen(false);
    if (!refocus) return;
    const opener = chatOpener.current;
    chatOpener.current = null;
    const target = opener?.isConnected ? opener : document.querySelector<HTMLElement>('[data-tool="ask"]') ?? document.querySelector<HTMLElement>("[data-session-pause]");
    target?.focus();
  };

  /* الجوال = دون 768px: لا مكان للشرائح بجانب المسرح ولا تحته، فتحلّ محلّه من زرّها وتعود إليه من الزرّ نفسه */
  const mobile = useIsMobile();
  /* الشرائح بجانب المسرح مفتوحة أول الحصة على الأعرض، ومخفية أول الحصة على الجوال (المسرح أولًا). حالتان لا واحدة، فعبور
     768px لا يُخفي ما فُتح ولا يفتح ما أُخفي: صفحة المصدر من النواة، والسابقة تبقى أثناء جلبٍ فلا تومض «لا شرائح» */
  const [slidesWanted, setSlidesWanted] = useState({ wide: true, phone: false });
  const slidesOpen = mobile ? slidesWanted.phone : slidesWanted.wide;
  /* على الجوال المسرح يبقى ظاهرًا ما دام لوح المحادثة مفتوحًا (الإجابة الحيّة تُرسم عليه)، فالشرائح لا تحلّ محلّه حينها */
  const slidesShown = slidesOpen && !(mobile && chatShown);
  const [slide, setSlide] = useState<SlidePage | null>(null);
  const nextSlide = shownSlide(slide, snapshot);
  if (nextSlide?.file !== slide?.file || nextSlide?.page !== slide?.page) setSlide(nextSlide);
  const slideUrl = slide ? slideFileUrl(jsonOrigin, courseSlug, chapterNo, slide.file) : null;
  /* سؤال فهم ينتظر نقرة والشرائح تغطّي المسرح على الجوال: المسرح يعود، فالجواب يُنقر عليه */
  const awaitingAnswer = snapshot?.playback?.checkpoint?.awaiting === true;
  const [wasAwaiting, setWasAwaiting] = useState(false);
  if (awaitingAnswer !== wasAwaiting) {
    setWasAwaiting(awaitingAnswer);
    if (awaitingAnswer && slidesWanted.phone) setSlidesWanted((wanted) => ({ ...wanted, phone: false }));
  }

  /* الفهرس: من 768px العمود على حافة البداية يمتدّ إلى لوح الفهرس، وعلى الجوال الورقة من الأسفل */
  const [outlineOpen, setOutlineOpen] = useState(false);
  /* عبور 768px يبدّل شكل الفهرس (ورقة ↔ عمود): لا يُفتح بالشكل الآخر وحده */
  const [outlineShape, setOutlineShape] = useState(mobile);
  if (outlineShape !== mobile) {
    setOutlineShape(mobile);
    setOutlineOpen(false);
  }
  const outlineOpener = useRef<HTMLElement | null>(null);
  const toggleOutline = (opener: HTMLElement) => {
    if (outlineOpen) {
      setOutlineOpen(false);
      return;
    }
    outlineOpener.current = opener;
    setOutlineOpen(true);
  };
  /* لا يبقى الفهرس مفتوحًا فوق شريط الانقطاع ولا بعد نهاية الحصة */
  const navigable = snapshot !== null && !snapshot.error && snapshot.ended === null && snapshot.phase !== "time-up";
  if (outlineOpen && snapshot && !navigable) setOutlineOpen(false);
  /* قفزة رفضتها النواة (مثلًا موضوع حُذف بعد إعادة النشر): تُقال في الشريط ما دام الموضع لم يتغيّر */
  const place = `${snapshot?.lesson}/${snapshot?.topic}`;
  const [jumpFailedAt, setJumpFailedAt] = useState<string | null>(null);
  const outlineActions = {
    ...actions,
    jump: (to: { lesson: string; topic?: string }) => {
      setJumpFailedAt(null);
      void actions.jump(to).then((ok) => {
        if (!ok) setJumpFailedAt(place);
      });
    },
  };

  const tools: SessionTools = {
    chat: chatShown,
    onChat: (opener) => {
      if (chatShown) {
        closeChat();
        return;
      }
      chatOpener.current = opener;
      focusChat.current = true;
      setChatOpen(true);
    },
    slides: slidesShown,
    onSlides: () => {
      /* على الجوال اللوح المفتوح يُبقي المسرح ظاهرًا (الإجابة الحيّة تُرسم عليه): زرّ الشرائح يُغلقه ويُظهر الشرائح مكانه
         والتركيز يبقى على الزرّ */
      if (mobile && chatShown) {
        closeChat({ refocus: false });
        setSlidesWanted((wanted) => ({ ...wanted, phone: true }));
        return;
      }
      setSlidesWanted((wanted) => (mobile ? { ...wanted, phone: !wanted.phone } : { ...wanted, wide: !wanted.wide }));
    },
    onOutline: toggleOutline,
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

  /* مؤشّر اليد فوق أجزاء المسرح القابلة للنقر: بالفأرة وحدها (لا مؤشّر على اللمس)، بإطار واحد في كل رسم، والنمط على العنصر مباشرةً
     فلا يُعاد رسم الشاشة مع كل حركة. القاعدة نفسها قاعدة النقر: بلا إجابات حيّة لا يفعل النقر شيئًا إلا اختيار جواب سؤال الفهم */
  const hover = useRef<{ x: number; y: number; allowed: boolean } | null>(null);
  const hoverFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(hoverFrame.current), []);
  const paintCursor = () => {
    hoverFrame.current = 0;
    const point = hover.current;
    const element = svg.current;
    if (!point || !element) return;
    element.style.cursor = point.allowed && engine.current?.tapAt(point.x, point.y) ? "pointer" : "";
  };


  /* لوح المحادثة: بجانب المسرح فوق الشرائح من 768px (`aside`)، وعلى الجوال بين المسرح والشريط بارتفاع محجوز يتّسع لصندوق
     الكتابة والمحادثة تُمرَّر داخله. الإجابة الحيّة تُرسم على المسرح (W5)، فيبقى المسرح ظاهرًا فوقه */
  const chatPanel = (sizing: string) => (
    <section
      ref={chatPanelRef}
      tabIndex={-1}
      aria-label={t("chat")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          closeChat();
        }
      }}
      className={`flex min-h-0 flex-col gap-2 overflow-y-auto rounded-xl border border-line bg-surface-2 p-3 animate-board-in focus-visible:outline-offset-[-2px] ${sizing}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="ps-1 text-sm font-semibold text-ink-2">{t("ask.form")}</h2>
        <button
          type="button"
          onClick={() => closeChat()}
          aria-label={t("closeChat")}
          title={t("closeChat")}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-surface hover:text-ink pointer-fine:md:h-8 pointer-fine:md:w-8"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
      <AskTranscript turns={askState.turns} lang={lang} onRetry={(turn) => ask?.flow.retry(turn)} className="min-h-16 flex-1" />
      {ask && snapshot && !snapshot.ended ? <AskComposer flow={ask.flow} snapshot={snapshot} text={draft} onText={setDraft} /> : null}
    </section>
  );

  return (
    <Shell reduce={reduce}>
      <TopBar
        phase={phase}
        courseName={courseName}
        chapterNo={chapterNo}
        detail={detail}
        supportHint={supportHint}
        exit={over ? "leave" : "end"}
        onExit={requestExit}
      />
      {/* مسار الدروس على الجوال — بديل العمود */}
      {snapshot && navigable ? (
        <OutlineTrack snapshot={snapshot} lang={lang} outline={outline} actions={outlineActions} open={mobile && outlineOpen} onOpen={toggleOutline} />
      ) : null}
      {/* `container-type: size` على الصفّ ليُحسب عرض عمود المسرح من ارتفاعه (وحدات الحاوية) بلا قياس بالجافاسكربت.
          `--stage-chrome`: ما يأخذه غير المسرح من ارتفاع العمود (النصّ المنطوق + فجوته + الشريط بسطر الحالة والكبسولة بصفّ
          واحد). إن التفّت الكبسولة أو ظهر صفّ فوقها نقص ارتفاع المسرح وحدّه الارتفاع فتبقى فسحة جانبية لا فراغ تحته */}
      <main
        ref={view}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 [--caption-h:calc(3*0.875rem*1.75)] md:flex-row md:gap-3 md:p-3 md:[--caption-h:calc(3*1rem*1.75)] md:[--stage-chrome:calc(var(--caption-h)+0.5rem+5.75rem)] md:[container-type:size]"
      >
        {snapshot && navigable ? (
          <OutlineRail
            snapshot={snapshot}
            lang={lang}
            outline={outline}
            actions={outlineActions}
            expanded={!mobile && outlineOpen}
            onExpand={toggleOutline}
            onFold={() => setOutlineOpen(false)}
            returnFocus={() => outlineOpener.current}
          />
        ) : null}

        {/* من 768px: لوح المحادثة فوق الشرائح، وتأخذان كل العرض الباقي بعد العمود وعمود المسرح. قبل عمود المسرح في الشجرة
            فيقع هو على حافة النهاية (يسار الصفحة العربية) كما قرّر ADR 0015: [العمود] [الشرائح، عريضة] [المسرح، طويل].
            ولا ينزل عن 19rem فتبقى الشريحة مقروءة عند 768px */}
        {!mobile && (slidesShown || chatShown) ? (
          <aside className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-2 md:min-w-[19rem]">
            {chatShown ? chatPanel(slidesShown ? "max-h-[60%] shrink-0" : "flex-1") : null}
            {slidesShown ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <SlidesPane slide={slide} url={slideUrl} />
              </div>
            ) : null}
          </aside>
        ) : null}

        {/* عمود المسرح: المسرح ونصّه المنطوق والشريط. من 768px عرضه ثلثا ما يتّسع له ارتفاعًا (2:3) ولا ينزل عن 20rem فتتّسع
            الكبسولة، وعلى حافة النهاية دائمًا (`ms-auto`) فلا يقفز إن طُويت الشرائح. على الجوال يملأ ما بين الشريط العلوي
            وشريط التحكّم */}
        <div
          data-testid="stage-column"
          className="flex min-h-0 min-w-0 flex-1 flex-col md:ms-auto md:w-[max(20rem,calc((100cqh-var(--stage-chrome))*600/900))] md:flex-[0_1_auto] md:min-w-[20rem]"
        >
          {/* المسرح بنسبته (600 × 900) أكبر ما يسعه صندوقه في المحورين (وحدات الحاوية)، والنصّ المنطوق تحته مباشرةً: الاثنان
              معًا في وسط المساحة فلا تنفصل الجملة عن السبورة. تُخفيه الشرائح على الجوال بـCSS لا بإزالته: المحرّك يملك الـ`svg` */}
          <div className={`relative min-h-0 flex-1 ${mobile && slidesShown ? "hidden" : "block"}`}>
            {/* الحاوية مطلقة داخل صندوق مرن: ارتفاعها معروف من أول قياس. لو كانت هي العنصر المرن نفسه لقُرئ ارتفاعها صفرًا
                (احتواء الحجم) في أول قياس فتُحسب وحدات الحاوية صفرًا لعناصر غير المسرح (النصّ المنطوق) */}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-hidden [container-type:size]">
              {/* الصندوق بنسبة المسرح بالضبط: النقر يُحسب من حدّه، فلا تجاوز بلا حشو. للنقر بالمؤشر وحده؛ مكافئه لقارئ الشاشة
                  ولوحة المفاتيح أزرار الاختيار في الشريط، والنصّ المنطوق تحته */}
              <svg
                ref={svg}
                data-tour="stage"
                aria-hidden="true"
                onPointerMove={(event) => {
                  if (event.pointerType !== "mouse") return;
                  hover.current = { x: event.clientX, y: event.clientY, allowed: !(askState.blocked && !snapshot?.playback?.checkpoint?.awaiting) };
                  if (!hoverFrame.current) hoverFrame.current = requestAnimationFrame(paintCursor);
                }}
                onPointerLeave={() => {
                  hover.current = null;
                  cancelAnimationFrame(hoverFrame.current);
                  hoverFrame.current = 0;
                  if (svg.current) svg.current.style.cursor = "";
                }}
                onClick={(event) => {
                  /* بلا إجابات حيّة (W8) النقر على جزء لا يفتح نقاشًا لا يُجاب: يُتجاهل. واختيار إجابة سؤال الفهم يبقى
                     يعمل (النواة تعدّه نقرًا على المسرح) */
                  if (askState.blocked && !snapshot?.playback?.checkpoint?.awaiting) return;
                  session.current?.handleTap(event.clientX, event.clientY);
                }}
                className={`block aspect-[600/900] shrink-0 rounded-lg border border-line ${STAGE_WIDTH}`}
              />
              {/* النصّ المنطوق: لا سطر قبل نطقه (النمط ٢) */}
              <p
                lang={lang}
                dir={lang === "ar" ? "rtl" : "ltr"}
                className={`h-[var(--caption-h)] shrink-0 overflow-y-auto px-2 text-center text-sm leading-[1.75] text-ink-2 md:text-base ${STAGE_WIDTH}`}
              >
                {sentence}
              </p>
            </div>
          </div>
          {/* الجوال: الشرائح مكان المسرح، ولوح المحادثة بين المسرح والشريط مضغوطًا فيتقلّص المسرح فوقه */}
          {mobile && slidesShown ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <SlidesPane slide={slide} url={slideUrl} />
            </div>
          ) : null}
          {mobile && chatShown ? chatPanel("h-[clamp(14rem,30dvh,16rem)] shrink-0") : null}
          {snapshot?.ended ? (
            <SessionEnded reason={snapshot.ended} onBack={onExit} />
          ) : snapshot ? (
            <SessionControls
              snapshot={snapshot}
              lang={lang}
              actions={actions}
              tools={tools}
              jumpFailed={jumpFailedAt === place}
              timeLeft={<TimeLeftNote secondsLeft={snapshot.secondsLeft} />}
              ask={ask ? {
                blocked: askState.blocked !== null,
                recording: voiceBusy,
                status: <AskStatus flow={ask.flow} link={ask.link} />,
              } : undefined}
            />
          ) : null}
        </div>
        {/* منطقة الإعلان الدائمة: مرسومة طوال الحصة خارج اللوح، فيُعلَن كل سطر جديد ولو انفتح اللوح معه أو كان مطويًّا */}
        <AskTranscript turns={askState.turns} lang={lang} announce />
      </main>
      {snapshot && navigable ? (
        <OutlineSheet
          open={mobile && outlineOpen}
          onOpenChange={(open) => setOutlineOpen(open)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            outlineOpener.current?.focus();
          }}
          snapshot={snapshot}
          lang={lang}
          outline={outline}
          actions={outlineActions}
        />
      ) : null}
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
