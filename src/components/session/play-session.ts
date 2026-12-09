import { createWebAudioClock, type AudioClock, type Session, type SessionEvent } from "@becan/player";
import { createChapterFiles, type LoadedChapter } from "@/lib/session/chapter-files";
import { contentImageUrl, type ContentOrigins } from "@/lib/session/content";
import { startDeadline, type Deadline } from "@/lib/session/timeouts";
import type { OpenedSession } from "@/lib/session/open-session";
import { directionOf } from "@/i18n/direction";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";
import { SILENT_WAV } from "./silent-wav";

/* توصيل الجلسة بالمتصفح: نواة الجلسة والمسرح من إصدار bcn-stage المضمَّن في `vendor/`
   (ADR 0014). وحدة المسرح لا تُحمَّل مع الصفحة — تحمل MathJax وقطعتها نحو 700 كيلوبايت مضغوطة — بل تُسخَّن حين تُركَّب الشاشة والفتح ممكن
   (`warmChapterFiles`) أو تُحمَّل عند الضغط (`loadChapterFiles`)؛ المنطق في `lib/session/chapter-files.ts`.
   النواة لا تعرف الخادم: ما تُصدره من أحداث يمرّ إلى `createProgressWriter`. */

type Stage = import("@becan/stage").Stage;

export type { LoadedChapter };

/** خطوط المسرح يخدمها التطبيق من `public/stage-fonts/<إصدار bcn-stage>/` (يحدّثها `scripts/update-stage.sh`): مجلدها باسم إصدار المحرّك المضمَّن (من
    `package.json`، يحقنه `next.config.ts`) فلا يقرأ محرّك جديد خطوطًا قديمة من ذاكرة المتصفح. فشل التحميل لا يُحفظ في الحزمة: المحاولة التالية تعيد الوجوه الفاشلة. */
export const STAGE_FONTS_URL = `/stage-fonts/${process.env.NEXT_PUBLIC_STAGE_VERSION}/`;

const files = createChapterFiles({
  importStage: () => import("@becan/stage"),
  importPlayer: () => import("@becan/player"),
  fontsUrl: STAGE_FONTS_URL,
});

/** يحمّل الوحدتين وخطوط المسرح و`chapter.json` عند الضغط (ما سُخِّن يُشارَك لا يُنزَّل ثانيةً). يُرفض بـ`ContentNotFoundError` إن لم يُنشر محتوى القاعدة. */
export const loadChapterFiles = files.load;

/** يبدأ تحميل ما يلزم الضغط دون انتظاره ولا يرمي. لا يرسل `POST /sessions`. */
export const warmChapterFiles = files.warm;

/** المسرح الداكن: سطح الجلسة. اتجاهه من لغة الشرح لا من لغة الواجهة. */
export function startPlayback(
  loaded: LoadedChapter,
  options: {
    svg: SVGSVGElement;
    clock: AudioClock;
    language: ExplanationLanguage;
    opened: Pick<OpenedSession, "pace" | "paces" | "resume" | "liveAnswers">;
    origins: ContentOrigins;
    courseId: string;
    onEvent: (event: SessionEvent) => void;
    /** المسرح الذي رُسم في الصفحة، للشاشة تسأله `tapAt` (بلا أثر جانبي) فتُظهر المؤشّر اليدويّ فوق الأجزاء القابلة للنقر */
    onStage?: (stage: Stage) => void;
  },
): Session {
  const { stage: engine, player } = loaded;
  const lang = sessionLang(options.language);
  let session: Session | null = null;
  const stage = engine.createStage(options.svg, {
    dir: directionOf(lang),
    theme: "dark",
    images: (id) => {
      const image = session?.snapshot().manifest?.images.find((i) => i.id === id);
      return image && { w: image.w, h: image.h, url: contentImageUrl(options.origins.media, options.courseId, id) };
    },
  });
  options.onStage?.(stage);
  session = player.createSession({
    stage,
    clock: options.clock,
    loader: loaded.loader,
    chapter: loaded.chapter,
    lang,
    pace: options.opened.pace,
    paces: options.opened.paces,
    resume: options.opened.resume,
    liveAnswers: options.opened.liveAnswers,
  });
  session.onEvent(options.onEvent);
  return session;
}

/** عنصر الصوت وساعته: يُنشآن مرة واحدة لكل حصة مفتوحة ويُفتح العنصر في ضغطة الطالب. */
export type Playback = {
  audio: HTMLAudioElement;
  clock: AudioClock;
  /** يمسح مهلة الجاهزية الجارية (عند ترك الحصة) */
  stopLimits: () => void;
};

export function createPlayback(): Playback {
  const audio = new Audio();
  /* مقطع صامت قصير في ضغطة «افتح الحصة» نفسها، فيبقى العنصر مفتوحًا للتشغيل بعد انتظار الشبكة (سفاري
     يشترط ذلك). الفشل لا يضرّ: يحاول التشغيل الأول مرة أخرى بضغطة الطالب. */
  audio.src = SILENT_WAV;
  audio.play().catch(() => undefined);
  const { clock, stopLimits } = boundedLoads(createWebAudioClock(audio));
  return { audio, clock, stopLimits };
}

/** يوقف الصوت ويفكّ المصدر عند ترك الحصة. */
export function releasePlayback({ audio, stopLimits }: Playback) {
  /* بعد فكّ المصدر لا يُحلّ التحميل الجاري ولا يُرفض، فمهلته تبقى تعدّ وترفض بعد ثلاثين ثانية من خروج الطالب (سجلّ خطأ بلا صاحب) */
  stopLimits();
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
}

/**
 * ساعة الصوت بمهلة لجاهزية كل ملف: `load` يُحلّ عند `canplay` أو يُرفض عند `error` فقط، فاتصال معلّق بلا خطأ يبقي النواة في «تحميل» للأبد
 * (لا مؤقّت في المشغّل). عند المهلة يُرفض فتضع النواة خطأها ويظهر شريط الانقطاع و«حاول مرة ثانية». العنصر لا يُلغى (التحميل يبقى في
 * الخلفية)؛ يستبدله `load` التالي. الخصائص (`positionMs`…) تُمرَّر حيّةً لا تُنسخ.
 *
 * مهلة واحدة جارية: `load` أحدث يمسح مؤقّت ما قبله (العنصر واحد، فما قبله يتبع نتيجة الأحدث أو يبقى معلّقًا ولا يُرفض بمؤقّته هو)، و`stopLimits`
 * يمسحها عند ترك الحصة. لا مؤقّت يبقى حيًّا بعد من يقرأ نتيجته.
 */
function boundedLoads(clock: AudioClock): { clock: AudioClock; stopLimits: () => void } {
  let current: Deadline<void> | null = null;
  const stopLimits = () => {
    current?.cancel();
    current = null;
  };
  return {
    stopLimits,
    clock: {
      load: (url) => {
        current?.cancel();
        const limit = startDeadline("audioReady", clock.load(url));
        current = limit;
        return limit.promise;
      },
      play: () => clock.play(),
      pause: () => clock.pause(),
      seek: (ms) => clock.seek(ms),
      get positionMs() {
        return clock.positionMs;
      },
      get durationMs() {
        return clock.durationMs;
      },
      onPosition: (listener) => clock.onPosition(listener),
      onEnded: (listener) => clock.onEnded(listener),
    },
  };
}
