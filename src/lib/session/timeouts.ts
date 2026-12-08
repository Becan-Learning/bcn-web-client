/* مُهَل مسار فتح الحصة وكتابة التقدّم: القيم كلها في مكان واحد، وكلٌّ منها من حجم ما تنقله الخطوة لا من تخمين واحد للجميع.

   الشبكة الرديئة تجعل الخطوة تعلق بلا خطأ (اتصال معلّق، لا قطع)، فتبقى حالة «جارٍ التحضير» للأبد. بعد المهلة ينزل الطالب إلى
   حالة التعذّر الموجودة («حاول مرة ثانية») والمحاولة التالية تبدأ من جديد.

   ما يُلغى بإشارة (`fetch`) يقطع الطلب فعلًا؛ وما لا يُلغى (`import()` ولا `FontFace.load()` ولا تحميل عنصر الصوت) لا يُوقَف:
   المهلة تتوقف عن انتظاره فقط (`withDeadline`) ويبقى يُنزَّل في الخلفية، فالمحاولة التالية قد تجده جاهزًا. */

export const TIMEOUTS_MS = {
  /* وحدة المسرح (`import("@becan/stage")`): قطعة واحدة نحو 2.1 ميغابايت خام و700 كيلوبايت مضغوطة، وأكبر ما يُنقَل في الفتح.
     على 400 كيلوبت/ث تبلغ 15 ثانية وعلى 150 كيلوبت/ث نحو 40 ثانية؛ وما بعد دقيقة ليس بطيئًا بل عالق. لا تُلغى، فتُنتظر فقط */
  engine: 60_000,
  /* خطوط المسرح: اثنا عشر ملف woff2 مجموعها 284 كيلوبايت (الحزمة تحمّلها كلها مهما كانت اللغة). لا تُلغى كذلك */
  fonts: 30_000,
  /* ملفات JSON من الشبكة (`chapter.json` و`lesson.json` وملف الموضوع): حتى 13 كيلوبايت، والزمن زمن رحلة لا زمن نقل
     (وإعادة الكتابة `/cdn` تضيف قفزة إلى الشبكة). تُلغى بإشارة، وتشمل قراءة الجسم */
  json: 15_000,
  /* `POST /sessions`: جسم صغير لكن الخادم يقفل خطة الحساب ويحسب الحدود في معاملة قد تبدأ ببادئة باردة. إن انقطع الطلب وقد
     نفّذه الخادم فالمحاولة التالية «تكمل المفتوحة» (`issueStudySession`) فلا تُفتح حصة ثانية ولا يُحسب شيء مرتين */
  openSession: 20_000,
  /* جاهزية الصوت (`canplay`) لملف الموضوع (1.5 إلى 2.5 ميغابايت): لا يلزم تنزيله كله بل ما يكفي لبدء التشغيل. لا يُلغى */
  audioReady: 30_000,
  /* كتابة نقطة الاستئناف والإيقاع: جسم من سطر واحد */
  progressWrite: 10_000,
  /* نبضة الحصة و`end` (`session-time-client.ts`): جسمهما سطر واحد كذلك. خارج مسار الفتح، تُجمَع هنا مع بقية المُهَل لا غير؛ القيمة كانت 10 ثوانٍ */
  heartbeat: 10_000,
} as const;

export type TimeoutStep = keyof typeof TIMEOUTS_MS;

/** انتهت مهلة خطوة. `step` اسمها للسجل. */
export class StepTimeoutError extends Error {
  constructor(readonly step: TimeoutStep, readonly ms: number) {
    super(`The "${step}" step did not finish within ${ms} ms`);
    this.name = "StepTimeoutError";
  }
}

/**
 * إشارة تُلغي بعد `ms`. بدل `AbortSignal.timeout` لأن مؤقّتها من `setTimeout` فتحكمه الاختبارات بمؤقّتات مزيّفة. تبقى الإشارة
 * حيّة حتى تنتهي قراءة الجسم فتشمل `response.json()`.
 */
export function timeoutSignal(step: TimeoutStep): AbortSignal {
  const controller = new AbortController();
  const ms = TIMEOUTS_MS[step];
  const timer = setTimeout(() => controller.abort(new StepTimeoutError(step, ms)), ms);
  /* لا يمسك Node (الاختبارات) ولا يضرّ المتصفح */
  (timer as { unref?: () => void }).unref?.();
  return controller.signal;
}

/**
 * ينتظر عملًا لا يُلغى بحدٍّ أقصى: يُرفض بـ`StepTimeoutError` بعد المهلة، ويبقى العمل نفسه يجري (رفضه المتأخر يُبتلع هنا).
 */
export function withDeadline<T>(step: TimeoutStep, work: Promise<T>): Promise<T> {
  const ms = TIMEOUTS_MS[step];
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeoutError(step, ms)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
