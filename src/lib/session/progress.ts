import type { SessionEvent } from "@becan/player";

/* ما تحفظه الجلسة من الجهاز: نقطة الاستئناف (`PUT /me/progress/:course/:chapter`) والإيقاع
   (`PUT /me/pace`) — hand-off §5 و§6. نواة الجلسة تُصدر الحدث وهذا يرسله؛ الإرسال بالترتيب
   فلا تسبق كتابةٌ قديمة أحدث منها. فشله لا يوقف الشرح: هي حالة استئناف لا تتبّع.
   ما ليس نقطة استئناف ولا إيقاعًا يُتجاهل صراحةً: `switch` شامل، فحدثٌ جديد في النواة يوقف البناء هنا. */

export function createProgressWriter(
  courseId: string,
  chapterNumber: number,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
) {
  let chain: Promise<unknown> = Promise.resolve();
  const put = async (path: string, body: unknown) => {
    try {
      const response = await fetchImpl(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        /* الخروج من الصفحة لا يقطع آخر كتابة */
        keepalive: true,
      });
      if (!response.ok) console.error("Progress write failed", { path, status: response.status });
    } catch (error) {
      console.error("Progress write failed", { path, error });
    }
  };
  return (event: SessionEvent) => {
    switch (event.type) {
      case "resume-point":
        chain = chain.then(() => put(`/api/v1/me/progress/${encodeURIComponent(courseId)}/${chapterNumber}`, event.resume));
        return;
      case "pace":
        chain = chain.then(() => put("/api/v1/me/pace", { pace: event.pace }));
        return;
      /* نهاية الحصة تحمل نقطة الاستئناف التي يجب أن تُحفظ (الحفظ مستقل عن إغلاق الحصة).
         نداء `end` نفسه في `session-time.ts`. */
      case "end":
        if (event.resume) {
          const resume = event.resume;
          chain = chain.then(() => put(`/api/v1/me/progress/${encodeURIComponent(courseId)}/${chapterNumber}`, resume));
        }
        return;
      /* رسائل الغرفة (`ask` و`stage`) ينشرها رابط المدرّس (`ask-flow.ts`) لا الخادم */
      case "ask":
      case "stage":
        return;
      /* «أنهِ الحصة؟» من الأمر `end_session` للباب الأمامي: واجهة التأكيد في W7 */
      case "confirm-end":
        return;
      default: {
        const unhandled: never = event;
        return unhandled;
      }
    }
  };
}
