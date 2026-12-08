import { createFetchLoader, type Loader } from "@becan/player";
import { timeoutSignal } from "./timeouts";

/* محتوى القاعدة على الشبكة — العقد: مواصفة حزمة المحتوى في مستودع العمل (§1).
   `courses/{course}/ch_{n}/base/chapter.json` يُشير إلى مجلد إصدار لكل درس.
   الفصل المنشور بلا `chapter.json` «قريبًا» ولا تُفتح له حصة (architecture §11). */

/** معرّف الفصل في الشبكة — `ch_{n}` (ADR 0005). */
export const chapterId = (chapterNumber: number) => `ch_${chapterNumber}`;

/** مجلد القاعدة للفصل، نسبةً إلى جذر التخزين. */
export const chapterBasePath = (courseId: string, chapterNumber: number) =>
  `courses/${courseId}/${chapterId(chapterNumber)}/base/`;

/** Bunny يردّ على ملف غير موجود بـ404، وبـ403 تحت بعض قواعد المنطقة: كلاهما «لم يُنشر بعد». */
const isMissing = (status: number) => status === 404 || status === 403;

/** هل نُشر محتوى القاعدة؟ يُقرأ على الخادم فيظهر «قريبًا» من أول رسم بلا تنزيل المسرح: 404 أو 403 يعني «لا».
    غير ذلك (شبكة، مهلة 3 ثوانٍ، 5xx) نفتح الصفحة وتعالج الجلسة التعذّر بإعادة المحاولة. */
export async function hasBaseContent(
  cdnUrl: string,
  courseId: string,
  chapterNumber: number,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(`${cdnUrl}/${chapterBasePath(courseId, chapterNumber)}chapter.json`, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    return !isMissing(response.status);
  } catch {
    return true;
  }
}

/** ملف غير موجود على الشبكة (404 أو 403، انظر `isMissing`). */
export class ContentNotFoundError extends Error {}

export type ContentOrigins = {
  /** منه ملفات JSON: `/cdn` (إعادة كتابة بنفس الأصل) أو الشبكة مباشرةً. */
  json: string;
  /** منه الصوت والصور: الشبكة مباشرةً. */
  media: string;
};

/**
 * محمِّل الجلسة: JSON من `origins.json` (لأن المنطقة لا ترسل CORS لملفات `.json`)، والصوت من
 * `origins.media`. الجذران هما الجذران نفسهما في القراءتين، فالتحويل إلى الشبكة المباشرة ضبطٌ فقط.
 */
export function createContentLoader(
  origins: ContentOrigins,
  courseId: string,
  chapterNumber: number,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Loader {
  const roots = (origin: string) => ({ chapter: `${origin}/${chapterBasePath(courseId, chapterNumber)}`, storage: `${origin}/` });
  const notFound: typeof fetch = async (input, init) => {
    /* `chapter.json` هو الملف الوحيد الذي يُعاد كتابته (كل نشر يوجّه درسًا إلى إصدار جديد)، والشبكة ترسله بـ`max-age` ثلاثين
       يومًا: بلا `no-cache` يعيد المتصفح نسخته القديمة فتُرفض بصيغة قديمة أو تُفتح إصدارات قديمة. يُسأل الخادم عنه كل مرة،
       وملفات الإصدارات لا تتغيّر أبدًا فتبقى في ذاكرة المتصفح */
    /* لكل ملف JSON مهلة (`timeouts.ts`) تشمل قراءة الجسم: المشغّل يقرأه بعد عودة هذه الدالة فتبقى الإشارة حيّة. بدونها يعلق «جارٍ التحضير»
       أو تحميل الدرس والموضوع على اتصال معلّق بلا خطأ؛ والفشل يصير «تعذّر الاتصال» بمحاولة جديدة */
    const options = { ...init, signal: timeoutSignal("json") };
    const response = await fetchImpl(input, String(input).endsWith("/chapter.json") ? { ...options, cache: "no-cache" } : options);
    if (isMissing(response.status)) throw new ContentNotFoundError(String(input));
    return response;
  };
  const json = createFetchLoader(roots(origins.json), notFound);
  const media = createFetchLoader(roots(origins.media));
  return { json: json.json, audioUrl: media.audioUrl };
}

/** رابط صورة الدرس — `courses/{course}/images/{id}.webp` (ADR 0012). */
export const contentImageUrl = (mediaOrigin: string, courseId: string, imageId: string) =>
  `${mediaOrigin}/courses/${courseId}/images/${imageId}.webp`;
