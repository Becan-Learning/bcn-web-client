import { createWebAudioClock, type AudioClock, type ChapterManifest, type Loader, type Session, type SessionEvent } from "@becan/player";
import { createContentLoader, contentImageUrl, type ContentOrigins } from "@/lib/session/content";
import type { OpenedSession } from "@/lib/session/open-session";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";
import { SILENT_WAV } from "./silent-wav";

/* توصيل الجلسة بالمتصفح: نواة الجلسة والمسرح من إصدار bcn-stage المضمَّن في `vendor/`
   (ADR 0014). الوحدتان تُحمَّلان عند فتح الحصة لا مع الصفحة — المسرح يحمل MathJax.
   النواة لا تعرف الخادم: ما تُصدره من أحداث يمرّ إلى `createProgressWriter`. */

type StageModule = typeof import("@becan/stage");
type Stage = import("@becan/stage").Stage;
type PlayerModule = typeof import("@becan/player");

/** خطوط المسرح يخدمها التطبيق من `public/stage-fonts/` (يحدّثها `scripts/update-stage.sh`). فشل التحميل لا يُحفظ في الحزمة: المحاولة التالية تعيد الوجوه الفاشلة. */
export const STAGE_FONTS_URL = "/stage-fonts/";

export type LoadedChapter = {
  stage: StageModule;
  player: PlayerModule;
  loader: Loader;
  chapter: ChapterManifest;
};

/**
 * يحمّل الوحدتين وخطوط المسرح و`chapter.json`. يُرفض بـ`ContentNotFoundError` إن لم يُنشر محتوى القاعدة،
 * وبغيره إن تعذّر الجلب أو كان `format` غير ما يشغّله المشغّل.
 */
export async function loadChapterFiles(origins: ContentOrigins, courseId: string, chapterNumber: number): Promise<LoadedChapter> {
  const [stage, player] = await Promise.all([import("@becan/stage"), import("@becan/player")]);
  const loader = createContentLoader(origins, courseId, chapterNumber);
  const [chapter] = await Promise.all([player.loadChapter(loader), stage.loadStageFonts(STAGE_FONTS_URL)]);
  return { stage, player, loader, chapter };
}

/** المسرح الداكن: سطح الجلسة. اتجاهه من لغة الشرح لا من لغة الواجهة. */
export function startPlayback(
  loaded: LoadedChapter,
  options: {
    svg: SVGSVGElement;
    clock: AudioClock;
    language: ExplanationLanguage;
    opened: Pick<OpenedSession, "pace" | "resume" | "liveAnswers">;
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
    dir: lang === "ar" ? "rtl" : "ltr",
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
    resume: options.opened.resume,
    liveAnswers: options.opened.liveAnswers,
  });
  session.onEvent(options.onEvent);
  return session;
}

/** عنصر الصوت وساعته: يُنشآن مرة واحدة لكل حصة مفتوحة ويُفتح العنصر في ضغطة الطالب. */
export type Playback = { audio: HTMLAudioElement; clock: AudioClock };

export function createPlayback(): Playback {
  const audio = new Audio();
  /* مقطع صامت قصير في ضغطة «افتح الحصة» نفسها، فيبقى العنصر مفتوحًا للتشغيل بعد انتظار الشبكة (سفاري
     يشترط ذلك). الفشل لا يضرّ: يحاول التشغيل الأول مرة أخرى بضغطة الطالب. */
  audio.src = SILENT_WAV;
  audio.play().catch(() => undefined);
  return { audio, clock: createWebAudioClock(audio) };
}

/** يوقف الصوت ويفكّ المصدر عند ترك الحصة. */
export function releasePlayback({ audio }: Playback) {
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
}
