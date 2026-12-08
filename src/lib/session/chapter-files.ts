import type { ChapterManifest, Loader } from "@becan/player";
import { createContentLoader, type ContentOrigins } from "./content";
import { StepTimeoutError, withDeadline } from "./timeouts";

/* ما يلزم فتح الحصة قبل `POST /sessions`: وحدة المسرح (قطعة واحدة نحو 700 كيلوبايت مضغوطة، ولا شيء يسبق تحميلها)، وخطوطه، و`chapter.json`.
   النواة (`@becan/player`) في حزمة الصفحة أصلًا (يستوردها `play-session.ts` استيرادًا ثابتًا لساعة الصوت) فلا قطعة لها تُسخَّن.

   تُسخَّن حين تُركَّب الشاشة والطالب يستطيع فتح حصة (`warm`)، فيجد الضغطُ ما يلزمه جاهزًا أو في الطريق. **`POST /sessions` ليس هنا ولا يُرسَل
   قبل الضغط**: يفتح حصة ويبدأ عدّاد المنحة. كل مورد بوعد واحد مشترك بين التسخين والضغط فلا تنزيل مزدوج. ما يحدث إن لم يكتمل ما بدأه التسخين
   يختلف بحسب المورد:
   - `chapter.json` (جلب بإشارة إلغاء): فشل التسخين أو انتهاء مهلته يُعاد في الضغط بجلب جديد ومهلته الكاملة (مرة واحدة)، فلا يفشل ضغطٌ لأن
     التسخين بدأ قبله بزمن؛
   - وحدة المسرح وخطوطها (لا تُلغيان): مهلة الضغط تتوقف عن الانتظار فقط، والتحميل يبقى جاريًا في وقت التشغيل، فالمحاولة التالية في الصفحة
     تنضمّ إليه ولا تبدأ من الصفر؛ وانتهاء المهلة مرتين متتاليتين لا يشفيه إلا تحميل الصفحة من جديد (`needsPageReload`)؛
   - قطعة رفضها وقت التشغيل (`ChunkLoadError`): تبقى مرفوضة طوال عمر الصفحة (انظر `isPoisonedChunk`)، فلا يُعاد `import()` لها. */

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
  /** مجلد خطوط المسرح (`public/stage-fonts/<إصدار bcn-stage>/`، `STAGE_FONTS_URL`) */
  fontsUrl: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

type Entry<T> = { promise: Promise<T>; startedAt: number; speculative: boolean; rejected: boolean };

/**
 * موردٌ بوعد واحد مشترك. `warm` يبدؤه تسخينًا، و`get` يشاركه إن كان جاريًا أو حديثًا أو يبدؤه.
 *
 * - وعد رُفض يُفرَّغ مكانه فلا يبقى مرفوضًا للأبد، إلا القطعة المسمَّمة (`isPoisonedChunk`): وقت التشغيل نفسه يبقيها مرفوضة، فتبقى هنا كذلك
 *   ويصل رفضها إلى الضغط فورًا بلا `import()` ثانٍ.
 * - وإن رُفض ما بدأه التسخين والضغط ينتظره جرّب الضغط بنفسه مرة واحدة (تحميل جديد ملكه) ثم يعرض فشله هو.
 * - مهلة `bound` على الانتظار لا على الوعد: لا يُرفض الوعد بها، فيبقى مكانه والتحميل جارٍ، وتنضمّ إليه المحاولة التالية.
 */
function createSlot<T>(now: () => number, maxAgeMs: number) {
  let entry: Entry<T> | null = null;
  const usable = (e: Entry<T> | null): e is Entry<T> => e !== null && now() - e.startedAt <= maxAgeMs;
  const start = (load: () => Promise<T>, speculative: boolean): Entry<T> => {
    const made: Entry<T> = { promise: Promise.resolve().then(load), startedAt: now(), speculative, rejected: false };
    entry = made;
    made.promise.then(undefined, (error: unknown) => {
      made.rejected = true;
      if (entry === made && !isPoisonedChunk(error)) entry = null;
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
          /* الجلب الذي بدأه التسخين انتهى (فشل أو مهلته هو) فللضغط تحميله الخاص بمهلته الكاملة؛ مهلة انتظار الضغط (لم يُرفض الوعد) لا تُعاد */
          if (e.rejected && e.speculative && !isPoisonedChunk(error)) return consume(start(load, false));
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
  /* الفصل الذي رُوعي مفتاحه: تغيّر الفصل أو الأصل يبدأ وعدًا جديدًا */
  let keyed: { key: string; slot: ReturnType<typeof createSlot<{ loader: Loader; chapter: ChapterManifest }>> } | null = null;
  /* مرات انتهاء مهلة الضغط لكل مورد لا يُلغى، متتالية: ما بعد الثانية لا يشفيه انتظار ثالث في الصفحة نفسها */
  const stalls = { engine: 0, fonts: 0 };

  const chapterSlot = (origins: ContentOrigins, courseId: string, chapterNumber: number) => {
    const key = `${origins.json}|${origins.media}|${courseId}|${chapterNumber}`;
    if (keyed?.key !== key) keyed = { key, slot: createSlot(now, CHAPTER_FRESH_MS) };
    const load = async () => {
      const player = await deps.importPlayer();
      const loader = createContentLoader(origins, courseId, chapterNumber, deps.fetchImpl);
      return { loader, chapter: await player.loadChapter(loader) };
    };
    return { slot: keyed.slot, load };
  };

  /* مهلة الضغط على مورد لا يُلغى، وعدّ المهلات المتتالية: ما أنجز أو فشل بغير مهلة يبدأ العدّ من جديد */
  const limit = <T>(step: "engine" | "fonts", work: Promise<T>): Promise<T> =>
    withDeadline(step, work).then(
      (value) => {
        stalls[step] = 0;
        return value;
      },
      (error: unknown) => {
        if (!(error instanceof StepTimeoutError)) {
          stalls[step] = 0;
          throw error;
        }
        stalls[step] += 1;
        throw stalls[step] >= 2 ? new StepTimeoutError(step, error.ms, true) : error;
      },
    );

  /* وحدة المسرح ثم خطوطها، من الحزمة نفسها: تحفظ وعد التحميل الجاري فتشاركه النداءات كلها (الملفات الاثنا عشر تُطلب مرة واحدة)، وتفرّغه عند
     الفشل فيُعاد الطلب. `bound` مهلة الضغط (التسخين بلا مهلة) */
  const withFonts = async (stage: StageModule, bound: typeof limit = (_step, work) => work) => {
    await bound("fonts", Promise.resolve().then(() => stage.loadStageFonts(deps.fontsUrl)));
    return stage;
  };

  return {
    /** يبدأ ما يلزم الضغط دون انتظاره: `chapter.json` ثم وحدة المسرح ثم خطوطها. لا يرمي ولا يرفض. */
    warm(origins: ContentOrigins, courseId: string, chapterNumber: number): void {
      const { slot, load } = chapterSlot(origins, courseId, chapterNumber);
      void slot.warm(load);
      void engine
        .warm(deps.importStage)
        .then((stage) => (stage ? withFonts(stage) : undefined))
        .catch(() => undefined);
    },

    /**
     * يحمّل الوحدتين وخطوط المسرح و`chapter.json`. يُرفض بـ`ContentNotFoundError` إن لم يُنشر محتوى القاعدة، وبـ`StepTimeoutError` إن علقت
     * وحدة المسرح أو خطوطها (`import()` و`FontFace.load()` لا يُلغيان فيُترك انتظارهما)، وبـ`ChunkLoadError` إن رفض وقت التشغيل القطعة، وبغيره
     * إن تعذّر الجلب (ملفات JSON لها إشارة إلغاء في `createContentLoader`) أو كان `format` غير ما يشغّله المشغّل. الفصل والمسرح يجريان معًا:
     * غياب المحتوى يظهر دون انتظار القطعة.
     */
    async load(origins: ContentOrigins, courseId: string, chapterNumber: number): Promise<LoadedChapter> {
      const { slot, load } = chapterSlot(origins, courseId, chapterNumber);
      const files = slot.get(load);
      const stage = engine
        .get(deps.importStage, (work) => limit("engine", work))
        .then((module) => withFonts(module, limit));
      const [loaded, module] = await Promise.all([files, stage]);
      return { stage: module, player: await deps.importPlayer(), loader: loaded.loader, chapter: loaded.chapter };
    },
  };
}

/**
 * هل رفض وقت التشغيل القطعة؟ وقت تشغيل Turbopack يحفظ نتيجة تحميل كل قطعة بعنوانها طوال عمر الصفحة (`loadChunkCached`): قطعة فشلت
 * (`ChunkLoadError`) تبقى مرفوضة ولو رجعت الشبكة، وكل `import()` بعدها يعيد الرفض نفسه بلا طلب شبكة. لا يعالج ذلك إلا تحميل الصفحة من جديد.
 */
export function isPoisonedChunk(error: unknown): boolean {
  return error instanceof Error && error.name === "ChunkLoadError";
}

/**
 * هل لا يشفى هذا الفشل بمحاولة ثانية في الصفحة نفسها؟ القطعة المسمَّمة (`isPoisonedChunk`)، أو مهلة وحدة المسرح أو خطوطها وقد جاءت مرتين
 * متتاليتين (`StepTimeoutError.repeated`). **مهلة واحدة لا تكفي**: قطعة بطيئة لكنها تصل تبقى جارية في وقت التشغيل، فالمحاولة في الصفحة
 * نفسها تنضمّ إلى وعدها وتنتهي، أما إعادة التحميل فتمسح ما نزل منها وتبدأ من الصفر (وعلى وصلة أبطأ من نحو 90 كيلوبت/ث لا تفتح الحصة أبدًا).
 * وخطوط المسرح العالقة تحفظها الحزمة بوعدها المعلّق فتنضمّ المحاولة إليه كذلك. أما فشل الخطوط برفض فتشفيه المحاولة (الحزمة تفرّغ وعدها).
 */
export function needsPageReload(error: unknown): boolean {
  if (error instanceof StepTimeoutError) return error.repeated && (error.step === "engine" || error.step === "fonts");
  return isPoisonedChunk(error);
}
