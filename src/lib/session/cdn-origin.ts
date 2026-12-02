/* أصل شبكة المحتوى (Bunny pull zone) — محتوى القاعدة: `courses/{course}/{chapter}/base/…`.

   الخادم وحده يقرؤه ولا `NEXT_PUBLIC_`: `next.config.ts` يبني منه إعادة الكتابة `/cdn/*`، والصفحة تمرّره إلى الجلسة
   لروابط الصوت والصور ولفحص `chapter.json`. **إعادة الكتابة تُثبَّت عند البناء** (تغيير `CONTENT_CDN_URL` يحتاج بناءً جديدًا
   لتتبعه ملفات JSON)، أما أصل الصوت والصور والفحص ووضع `CONTENT_CDN_DIRECT` فتُقرأ وقت التشغيل.
   بلا ملفات من المشروع هنا كي يستورده `next.config.ts` بمسار نسبي. */

/** شبكة الاختبار — تُستعمل في التطوير فقط حين لا يُضبط المتغير. */
export const DEV_CONTENT_CDN = "https://bcn-test.b-cdn.net";

export function contentCdnUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.CONTENT_CDN_URL?.trim().replace(/\/+$/, "");
  if (url) return url;
  if (env.NODE_ENV === "production") throw new Error("CONTENT_CDN_URL is required in production");
  return DEV_CONTENT_CDN;
}

/** `CONTENT_CDN_DIRECT=1` (وقت التشغيل): المتصفح يجلب ملفات JSON من الشبكة مباشرةً حين ترسل رأس CORS لها، فلا تُستعمل `/cdn/*`. */
export function contentCdnDirect(env: Record<string, string | undefined> = process.env): boolean {
  return env.CONTENT_CDN_DIRECT?.trim() === "1";
}
