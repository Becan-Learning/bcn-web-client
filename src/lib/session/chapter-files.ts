import type { ChapterManifest, Loader } from "@becan/player";
import { createContentLoader, type ContentOrigins } from "./content";
import { StepTimeoutError, withDeadline } from "./timeouts";

/* ما يلزم فتح الحصة قبل `POST /sessions`: وحدة المسرح (قطعة واحدة نحو 700 كيلوبايت مضغوطة، ولا شيء يسبق تحميلها)، وخطوطه، و`chapter.json`.
   النواة (`@becan/player`) في حزمة الصفحة أصلًا (يستوردها `play-session.ts` استيرادًا ثابتًا لساعة الصوت) فلا قطعة لها تُسخَّن.

   تُسخَّن حين تُركَّب الشاشة والطالب يستطيع فتح حصة (`warm`)، فيجد الضغطُ ما يلزمه جاهزًا أو في الطريق. **`POST /sessions` ليس هنا ولا يُرسَل
   قبل الضغط**: يفتح حصة ويبدأ عدّاد المنحة. كل مورد بوعد واحد مشترك بين التسخين والضغط فلا تنزيل مزدوج؛ وفشل التسخين لا يسمّم الضغط
   (يُبدأ تحميل جديد في الضغط)، وانتظار الضغط له مهلته (`timeouts.ts`) ولا يُسقط وعد التسخين الجاري إلا إن أُهمل. */

type StageModule = typeof import("@becan/stage");
type PlayerModule = typeof import("@becan/player");

export type LoadedChapter = {
  stage: StageModule;
  player: PlayerModule;
  loader: Loader;
  chapter: ChapterManifest;
};

/** عمر `chapter.json` الأقصى لإعادة استعماله في الضغط. كل نشر يوجّه الدروس إلى إصدارات جديدة (انظر `createContentLoader`) فلا تُعاد نسخة قديمة
    طالما بقي الطالب على الشاشة: بعد دقيقة يُجلب من جديد. إصدارات الدروس نفسها لا تتغيّر، فنسخة عمرها دقيقة تفتح محتوى صالحًا. */
export const CHAPTER_FRESH_MS = 60_000;

export type ChapterFilesDeps = {
  importStage: () => Promise<StageModule>;
  importPlayer: () => Promise<PlayerModule>;
  /** مجلد خطوط المسرح (`public/stage-fonts/`) */
  fontsUrl: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

type Entry<T> = { promise: Promise<T>; startedAt: number; speculative: boolean };

/**
 * موردٌ بوعد واحد مشترك. `warm` يبدؤه تسخينًا، و`get` يشاركه إن كان جاريًا أو حديثًا أو يبدؤه. وعد فشل يُفرَّغ مكانه فلا يبقى مرفوضًا للأبد.
 * وإن فشل ما بدأه التسخين انتظره الضغط، يجرّب الضغط بنفسه مرة واحدة (تحميل جديد ملكه) ثم يعرض فشله هو.
 */
function createSlot<T>(now: () => number, maxAgeMs: number) {
  let entry: Entry<T> | null = null;
  const usable = (e: Entry<T> | null): e is Entry<T> => e !== null && now() - e.startedAt <= maxAgeMs;
  const start = (load: () => Promise<T>, speculative: boolean): Entry<T> => {
    const made: Entry<T> = { promise: Promise.resolve().then(load), startedAt: now(), speculative };
    entry = made;
    made.promise.then(undefined, () => {
      if (entry === made) entry = null;
    });
    return made;
  };
  return {
    /** لا يرفض أبدًا؛ يعيد القيمة أو `undefined` */
    warm(load: () => Promise<T>): Promise<T | undefined> {
      const e = usable(entry) ? entry : start(load, true);
      return e.promise.then((value) => value, () => undefined);
    },
    get(load: () => Promise<T>, bound: (work: Promise<T>) => Promise<T> = (work) => work): Promise<T> {
      const consume = async (e: Entry<T>): Promise<T> => {
        try {
          return await bound(e.promise);
        } catch (error) {
          /* ما أُهمل بمهلة يُترك مكانه فارغًا: المحاولة التالية تبدأ تحميلًا جديدًا بدل الانضمام إلى معلّق */
          if (entry === e) entry = null;
          if (e.speculative && !(error instanceof StepTimeoutError)) return consume(start(load, false));
          throw error;
        }
      };
      return consume(usable(entry) ? entry : start(load, false));
    },
  };
}

export function createChapterFiles(deps: ChapterFilesDeps) {
  const now = deps.now ?? Date.now;
  const engine = createSlot<StageModule>(now, Infinity);
  let chapter: { key: string; slot: ReturnType<typeof createSlot<{ loader: Loader; chapter: ChapterManifest }>> } | null = null;

  const chapterSlot = (origins: ContentOrigins, courseId: string, chapterNumber: number) => {
    const key = `${origins.json}|${origins.media}|${courseId}|${chapterNumber}`;
    if (chapter?.key !== key) chapter = { key, slot: createSlot(now, CHAPTER_FRESH_MS) };
    const load = async () => {
      const player = await deps.importPlayer();
      const loader = createContentLoader(origins, courseId, chapterNumber, deps.fetchImpl);
      return { loader, chapter: await player.loadChapter(loader) };
    };
    return { slot: chapter.slot, load };
  };

  /* الخطوط من الحزمة نفسها: تحفظ وعد التحميل الجاري فتشاركه النداءات كلها (الملفات الاثنا عشر تُطلب مرة واحدة)، وتفرّغه عند الفشل فيُعاد الطلب */
  const loadFonts = (stage: StageModule) => Promise.resolve().then(() => stage.loadStageFonts(deps.fontsUrl));

  return {
    /** يبدأ ما يلزم الضغط دون انتظاره: `chapter.json` ثم وحدة المسرح ثم خطوطها. لا يرمي ولا يرفض. */
    warm(origins: ContentOrigins, courseId: string, chapterNumber: number): void {
      const { slot, load } = chapterSlot(origins, courseId, chapterNumber);
      void slot.warm(load);
      void engine
        .warm(deps.importStage)
        .then((stage) => (stage ? loadFonts(stage) : undefined))
        .catch(() => undefined);
    },

    /**
     * يحمّل الوحدتين وخطوط المسرح و`chapter.json`. يُرفض بـ`ContentNotFoundError` إن لم يُنشر محتوى القاعدة، وبـ`StepTimeoutError` إن علقت
     * وحدة المسرح أو خطوطها (`import()` و`FontFace.load()` لا يُلغيان فيُترك انتظارهما)، وبغيره إن تعذّر الجلب (ملفات JSON لها إشارة إلغاء
     * في `createContentLoader`) أو كان `format` غير ما يشغّله المشغّل. الفصل والمسرح يجريان معًا: غياب المحتوى يظهر دون انتظار القطعة.
     */
    async load(origins: ContentOrigins, courseId: string, chapterNumber: number): Promise<LoadedChapter> {
      const { slot, load } = chapterSlot(origins, courseId, chapterNumber);
      const files = slot.get(load);
      const stage = engine
        .get(deps.importStage, (work) => withDeadline("engine", work))
        .then(async (module) => {
          await withDeadline("fonts", loadFonts(module));
          return module;
        });
      const [loaded, module] = await Promise.all([files, stage]);
      return { stage: module, player: await deps.importPlayer(), loader: loaded.loader, chapter: loaded.chapter };
    },
  };
}

/**
 * هل لا يشفى هذا الفشل بمحاولة ثانية في الصفحة نفسها؟ وقت تشغيل Turbopack يحفظ نتيجة تحميل كل قطعة بعنوانها طوال عمر الصفحة (`loadChunkCached`): قطعة
 * فشلت (`ChunkLoadError`) تبقى مرفوضة ولو رجعت الشبكة، وقطعة علقت تبقى معلّقة، فكل `import()` بعدها يعيد الوعد نفسه. وخطوط المسرح العالقة تحفظها
 * الحزمة بوعدها المعلّق كذلك. لا يعالج ذلك إلا تحميل الصفحة من جديد. أما فشل الخطوط برفض فتشفيه المحاولة (الحزمة تفرّغ وعدها).
 */
export function needsPageReload(error: unknown): boolean {
  if (error instanceof StepTimeoutError) return error.step === "engine" || error.step === "fonts";
  return error instanceof Error && error.name === "ChunkLoadError";
}
