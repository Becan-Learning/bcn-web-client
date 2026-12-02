import type { ChapterManifest, Loader, Session, SessionEvent } from "@becan/player";
import { createContentLoader, contentImageUrl, type ContentOrigins } from "@/lib/session/content";
import type { OpenedSession } from "@/lib/session/open-session";
import { sessionLang, type ExplanationLanguage } from "./explanation-language";

/* توصيل الجلسة بالمتصفح: نواة الجلسة والمسرح من إصدار bcn-stage المضمَّن في `vendor/`
   (ADR 0014). الوحدتان تُحمَّلان عند فتح الحصة لا مع الصفحة — المسرح يحمل MathJax.
   النواة لا تعرف الخادم: ما تُصدره من أحداث يمرّ إلى `createProgressWriter`. */

type StageModule = typeof import("@becan/stage");
type PlayerModule = typeof import("@becan/player");

export type LoadedChapter = {
  stage: StageModule;
  player: PlayerModule;
  loader: Loader;
  chapter: ChapterManifest;
};

/** خطوط المسرح تخدمها الصفحة نفسها (`public/stage-fonts`، يحدّثها `scripts/update-stage.sh`). */
const STAGE_FONTS = "/stage-fonts/";

/**
 * يحمّل الوحدتين وخطوط المسرح و`chapter.json`. يُرفض بـ`ContentNotFoundError` إن لم يُنشر محتوى القاعدة،
 * وبغيره إن تعذّر الجلب أو كان `format` غير ما يشغّله المشغّل.
 */
export async function loadChapterFiles(origins: ContentOrigins, courseId: string, chapterNumber: number): Promise<LoadedChapter> {
  const [stage, player] = await Promise.all([import("@becan/stage"), import("@becan/player")]);
  const loader = createContentLoader(origins, courseId, chapterNumber);
  const [chapter] = await Promise.all([
    player.loadChapter(loader),
    stage.loadStageFonts(new URL(STAGE_FONTS, location.origin)),
  ]);
  return { stage, player, loader, chapter };
}

/** المسرح الداكن: سطح الجلسة. اتجاهه من لغة الشرح لا من لغة الواجهة. */
export function startPlayback(
  loaded: LoadedChapter,
  options: {
    svg: SVGSVGElement;
    audio: HTMLAudioElement;
    language: ExplanationLanguage;
    opened: OpenedSession;
    origins: ContentOrigins;
    courseId: string;
    onEvent: (event: SessionEvent) => void;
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
  session = player.createSession({
    stage,
    clock: player.createWebAudioClock(options.audio),
    loader: loaded.loader,
    chapter: loaded.chapter,
    lang,
    pace: options.opened.pace,
    resume: options.opened.resume,
  });
  session.onEvent(options.onEvent);
  return session;
}

/* ملف صوتي صامت (50 ملّي ثانية) يُشغَّل في ضغطة «افتح الحصة» نفسها، فيبقى عنصر الصوت مفتوحًا للتشغيل بعد انتظار
   الشبكة (سفاري يشترط ذلك). الفشل لا يضرّ: يحاول التشغيل الأول مرة أخرى بضغطة الطالب. */
const SILENT_WAV = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";

export function unlockAudio(audio: HTMLAudioElement) {
  audio.src = SILENT_WAV;
  audio.play().catch(() => undefined);
}
