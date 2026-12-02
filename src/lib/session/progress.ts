import type { SessionEvent } from "@becan/player";

/* ما تحفظه الجلسة من الجهاز: نقطة الاستئناف (`PUT /me/progress/:course/:chapter`) والإيقاع
   (`PUT /me/pace`) — hand-off §5 و§6. نواة الجلسة تُصدر الحدث وهذا يرسله؛ الإرسال بالترتيب
   فلا تسبق كتابةٌ قديمة أحدث منها. فشله لا يوقف الشرح: هي حالة استئناف لا تتبّع. */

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
    chain = chain.then(() => event.type === "resume-point"
      ? put(`/api/v1/me/progress/${encodeURIComponent(courseId)}/${chapterNumber}`, event.resume)
      : put("/api/v1/me/pace", { pace: event.pace }));
  };
}
