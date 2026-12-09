"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { titleIn, type Lang, type Session, SessionEvent, SessionSnapshot } from "@becan/player";
import type { Stage as StageEngine } from "@becan/stage";
import { createAckPlayer } from "@/lib/session/ack-clip";
import { createAskFlow, type AskFlow, type AskState } from "@/lib/session/ask-flow";
import type { OpenedSession } from "@/lib/session/open-session";
import { loadRoomContract } from "@/lib/session/room-contract";
import { clipProgress, sameScreen, type ProgressFeed } from "@/lib/session/screen-snapshot";
import { callTutor } from "@/lib/session/tutor-dispatch";
import { createTutorLink, type TutorLink } from "@/lib/session/tutor-link";
import { acquireLivekitMic, connectLivekitRoom, createAgentAudio } from "@/lib/session/tutor-room";
import { useAskState } from "./ask-chat";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";
import { startPlayback, type LoadedChapter, type Playback } from "./play-session";

/* نواة الحصة الجارية وما يُنشأ معها ويُتلف معها: الجلسة على المسرح (`startPlayback`)، والاشتراك في لقطاتها، والتحية، و«اسأل» (رابط
   المدرّس والإقرار وإطار السؤال بعد تحميل عقد الغرفة). `startSessionCore` يفعل ذلك كله بترتيبه ويعيد ما يُتلفه بالترتيب المعاكس
   المعتمد، بلا React فيُختبر وحده؛ و`useSessionCore` يربطه بالشاشة: أثرٌ واحد يُنشئ النواة عند التركيب ويُتلفها عند الخروج، ويعيد
   إنشاءها في مكانها بعد فشل (`retry`). */

/** ما يبقى من حصة إلى نواتها التالية بعد فشل: الوتيرة ونقطة الاستئناف كما أصدرتهما النواة، والسقف ووتائر الحصة كما فُتحت بهما
    (الوتائر لا تتغيّر ما دامت الحصة مفتوحة) */
export type CoreProgress = Pick<OpenedSession, "pace" | "paces" | "resume" | "liveAnswers">;

/** «اسأل»: رابط المدرّس والإطار الذي يربطه بالنواة؛ يُنشآن مع النواة ويُتلفان معها */
export type CoreAsk = { flow: AskFlow; link: TutorLink };

export type CoreSetup = {
  loaded: LoadedChapter;
  playback: Playback;
  svg: SVGSVGElement;
  /** موضع المقطع لخطّ التقدّم: يُكتب مع كل لقطة خارج React */
  progress: ProgressFeed & { set: (value: number | null) => void };
  language: ExplanationLanguage;
  origins: { json: string; media: string };
  courseSlug: string;
  sessionId: string;
  /** من أين تبدأ النواة: ما بلغته السابقة، أو ما فُتحت به الحصة */
  from: CoreProgress;
  /** يُقرأ حين يُرسل سؤال بلا كلمات: النصّان بلغة الحصة يتبعان الرسائل */
  explainThis: { readonly ar: string; readonly en: string };
};

/** ما تسمعه الشاشة من النواة، بترتيب حدوثه */
export type CoreListeners = {
  /** الجلسة الحيّة حين تُنشأ، وnull حين تُتلف */
  session: (session: Session | null) => void;
  /** المسرح الحيّ حين يُرسم، وnull حين تُتلف النواة */
  engine: (stage: StageEngine | null) => void;
  /** لقطة تختلف في ما يُرى عن آخر ما سُلِّم (`sameScreen`) */
  snapshot: (snapshot: SessionSnapshot) => void;
  event: (event: SessionEvent) => void;
  /** رابط زمن الحصة بالنواة (`SessionTime.bind`) */
  bind: (session: Session) => () => void;
  ask: (ask: CoreAsk | null) => void;
  /** خرج المدرّس من الحصة (انتهى الدخول) */
  signedOut: () => void;
  /** تُتلف النواة: ما ينتظر منها جوابًا يُطوى (نافذة «أنهِ الحصة؟») */
  stopping: () => void;
};

/**
 * يُنشئ النواة بالترتيب: الجلسة على المسرح ← زمن الحصة ← الاشتراك في اللقطات ← التحية ← رابط المدرّس ← الإقرار ← (بعد عقد الغرفة)
 * إطار السؤال. ويعيد ما يُتلفها: المسرح ← ما ينتظر منها ← الإطار ← الرابط ← «اسأل» ← الاشتراك ← زمن الحصة ← الجلسة. عنصر الصوت
 * وساعته والـsvg وخطّ التقدّم ليست منها: تبقى للحصة كلها، فلا تتراكم ساعات ولا يُعاد رسم المسرح من الصفر بعد فشل.
 */
export function startSessionCore(setup: CoreSetup, on: CoreListeners): () => void {
  const { loaded, svg, progress, language, sessionId } = setup;
  const lang: Lang = sessionLang(language);
  const s = startPlayback(loaded, {
    svg,
    clock: setup.playback.clock,
    language,
    opened: setup.from,
    origins: setup.origins,
    courseId: setup.courseSlug,
    onStage: (made) => on.engine(made),
    onEvent: (event) => on.event(event),
  });
  on.session(s);
  const unbind = on.bind(s);
  /* مقطع عام لم يُحمَّل (تأكيد وتيرة أو «لا أقدر» ناقص في أصوات الدرس): ليس فشل جلسة. الأمر تمّ والشرح عاد إلى مكانه؛
     لا شريط انقطاع ولا إعادة، والسطر في المحادثة يقول ما حدث. يُسجَّل للمطوّر فقط */
  let warnedClip: unknown = null;
  /* النواة تُصدر لقطة مع كل إطار ما دام الصوت يُسمع: خطّ التقدّم يتبعها كلها، والشاشة لا تُعاد إلا حين يتغيّر ما يُرى */
  let shown: SessionSnapshot | null = null;
  const off = s.subscribe((snap) => {
    progress.set(clipProgress(snap));
    if (!shown || !sameScreen(shown, snap)) {
      shown = snap;
      on.snapshot(snap);
    }
    const failed = snap.playback?.clipError ?? null;
    if (failed && failed !== warnedClip) console.warn(`The voice has no usable "${failed.clip}" clip:`, failed.message);
    warnedClip = failed;
  });
  s.greet().catch((error) => console.error("Failed to start the greeting:", error));

  /* المدرّس يُنادى بالنيّة لا بالفتح: الرابط ساكن حتى يركّز الطالب صندوق الكتابة أو يرسل */
  const link = createTutorLink({
    dispatch: async () => {
      const outcome = await callTutor(sessionId);
      if (outcome.kind === "signed-out") on.signedOut();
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
        session: s, link, contract, ack, lang, explainThis: setup.explainThis,
        /* عنوان هدف القفزة لسطر المحادثة: الدرس من `chapter.json`، والموضوع من قائمة الدرس الجاري إن كان هو الهدف */
        placeOf: (lesson, topic) => {
          const snap = s.snapshot();
          if (topic && snap.lesson === lesson) {
            const found = snap.manifest?.topics.find((x) => x.slug === topic);
            if (found) return titleIn(found.title, lang, found.slug);
          }
          const found = loaded.chapter.lessons.find((l) => l.slug === lesson);
          return found ? titleIn(found.title, lang, found.slug) : null;
        },
      });
      on.ask({ flow, link });
    },
    (error) => console.error("Failed to load the room contract:", error),
  );
  return () => {
    cancelled = true;
    on.engine(null);
    on.stopping();
    flow?.dispose();
    link.close();
    on.ask(null);
    off();
    unbind();
    s.dispose();
    on.session(null);
  };
}

/** ما تأخذه الشاشة من النواة */
export type SessionCore = {
  /** null قبل أول لقطة، وبعد «حاول مرة ثانية» حتى تصل لقطة النواة الجديدة */
  snapshot: SessionSnapshot | null;
  session: RefObject<Session | null>;
  /** مسرح الصفحة الحيّ: يُسأل `tapAt` لمؤشّر اليد فوق الأجزاء القابلة للنقر */
  engine: RefObject<StageEngine | null>;
  ask: CoreAsk | null;
  askState: AskState;
  /** نقطة الاستئناف التي بلغتها النواة إن كانت تنهي الحصة الآن (`time-up`، لا ثوانيَ باقية)، وإلا null: الخروج حينها يكتبها بنفسه
      لأن حدث `end` الذي يكتبها يضيع مع الفكّ */
  resumeIfEnding: () => CoreProgress["resume"];
  /** يعيد إنشاء النواة في مكانها بعد فشل (بلا `POST /sessions` ثانية) من حيث بلغت لا من نقطة الفتح */
  retry: () => void;
};

/**
 * النواة على الشاشة. تعتمد على قيم أولية لا على كائن `origins`: إعادة رسم الصفحة (`router.refresh()`) لا تُتلف جلسة جارية ولا تعيد
 * التحية. الـsvg في الصفحة حين يجري الأثر: الإطار أدخله في أثر التخطيط (`StageFrame`) قبله. `time` ثابتة الهوية للحصة كلها؛ تغيّرها
 * يعيد إنشاء النواة كما يعيدها تغيّر الفصل أو اللغة. النصّان و`signIn` و`onEvent` و`onStopping` في مراجع فلا تُبنى النواة من جديد
 * لتغيّر الموجّه أو اللغة، ولا لأن الشاشة مرّرت دالّة بهوية جديدة: نواة تُعاد بلا داعٍ تعيد التحية وتبدأ الدرس من أوله.
 */
export function useSessionCore({
  loaded,
  playback,
  svg,
  progress,
  language,
  origins,
  courseSlug,
  chapterNo,
  opened,
  time,
  explainThis,
  signIn,
  onEvent,
  onStopping,
}: {
  loaded: LoadedChapter;
  playback: Playback;
  svg: SVGSVGElement;
  progress: CoreSetup["progress"];
  language: ExplanationLanguage;
  origins: { json: string; media: string };
  courseSlug: string;
  chapterNo: number;
  opened: OpenedSession;
  time: { bind: (session: Session) => () => void };
  explainThis: RefObject<{ ar: string; en: string }>;
  signIn: RefObject<() => void>;
  onEvent: (event: SessionEvent) => void;
  onStopping: () => void;
}): SessionCore {
  const session = useRef<Session | null>(null);
  const engine = useRef<StageEngine | null>(null);
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null);
  /* تُنشأ النواة من جديد في مكانها بعد فشل (بلا `POST /sessions` ثانية) من حيث بلغت لا من نقطة الفتح */
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<CoreProgress>({ pace: opened.pace, paces: opened.paces, resume: opened.resume, liveAnswers: opened.liveAnswers });
  const [ask, setAsk] = useState<CoreAsk | null>(null);
  const askState = useAskState(ask?.flow ?? null);
  const { json: jsonOrigin, media: mediaOrigin } = origins;
  const sessionId = opened.sessionId;
  /* آخر ما مرّرته الشاشة؛ يُكتب في أثرٍ يسبق أثر النواة فيجده عند أول حدث */
  const handlers = useRef({ onEvent, onStopping });
  useEffect(() => {
    handlers.current = { onEvent, onStopping };
  });

  useEffect(
    () =>
      startSessionCore(
        {
          loaded, playback, svg, progress, language, courseSlug, sessionId,
          origins: { json: jsonOrigin, media: mediaOrigin },
          from: latest.current,
          explainThis: { get ar() { return explainThis.current.ar; }, get en() { return explainThis.current.en; } },
        },
        {
          session: (s) => {
            session.current = s;
          },
          engine: (made) => {
            engine.current = made;
          },
          snapshot: setSnapshot,
          event: (event) => {
            if (event.type === "resume-point") latest.current = { ...latest.current, resume: event.resume };
            else if (event.type === "pace") latest.current = { ...latest.current, pace: event.pace };
            handlers.current.onEvent(event);
          },
          bind: (s) => time.bind(s),
          ask: setAsk,
          signedOut: () => signIn.current(),
          stopping: () => handlers.current.onStopping(),
        },
      ),
    // `chapterNo` يتبع `courseSlug`: فصل آخر نواة أخرى
    [svg, progress, loaded, playback, language, jsonOrigin, mediaOrigin, courseSlug, chapterNo, time, attempt, sessionId, explainThis, signIn],
  );

  const retry = useCallback(() => {
    setSnapshot(null);
    setAttempt((n) => n + 1);
  }, []);
  const resumeIfEnding = useCallback(() => {
    const resume = latest.current.resume;
    return resume && session.current?.snapshot().secondsLeft === 0 ? resume : null;
  }, []);

  return { snapshot, session, engine, ask, askState, resumeIfEnding, retry };
}
