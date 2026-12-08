import type { BackendResult } from "./read-backend";

/* تعذّر الخادم لا يُقرأ «غير موجود» ولا «لستَ مسجَّلًا» ولا «قائمة فارغة».

   `readBackend` يردّ نتيجةً مكتوبة لا يرمي، فتقرؤها الصفحة بحسب ما تريد. الانقطاع
   (لا اتصال · 5xx · 408 · 429 · ردّ لا يطابق المخطّط) يُرمى هنا فتلتقطه `error.tsx`؛
   أما ردّ الخادم الصريح (404 وأخواته) فهو جوابٌ تقرّر الصفحة معناه. */

/** الخادم لم يُجِب جوابًا يُبنى عليه قرار: تُعرض له شاشة الخطأ لا 404. */
export class BackendUnavailableError extends Error {
  constructor(readonly failure: { kind: "network" | "http" | "invalid"; status?: number; code?: string }) {
    super(`Backend unavailable (${failure.kind}${failure.status ? ` ${failure.status}` : ""}${failure.code ? ` ${failure.code}` : ""})`);
    this.name = "BackendUnavailableError";
  }
}

/** انقطاع لا جواب: شبكة، أو ردّ غير صالح، أو 5xx، أو طلب أُعيد لاحقًا (408 · 429). */
export function isOutage<T>(result: BackendResult<T>): result is Extract<BackendResult<T>, { ok: false }> {
  if (result.ok) return false;
  if (result.kind !== "http") return true;
  const status = result.status ?? 0;
  return status >= 500 || status === 408 || status === 429;
}

function outage(result: Extract<BackendResult<unknown>, { ok: false }>) {
  return new BackendUnavailableError({ kind: result.kind, status: result.status, code: result.code });
}

/** البيانات، أو `null` إن ردّ الخادم برفضٍ صريح (404 · 403 · 409…)، وترمي عند الانقطاع.
    `readOrNull(result) ?? notFound()` — الغائب غائب، والمنقطع منقطع. */
export function readOrNull<T>(result: BackendResult<T>): T | null {
  if (result.ok) return result.data;
  if (isOutage(result)) throw outage(result);
  return null;
}

/** البيانات، وترمي لأي فشل: لقراءة لا معنى للصفحة بدونها (قائمة المقررات). */
export function readOrThrow<T>(result: BackendResult<T>): T {
  if (result.ok) return result.data;
  throw outage(result);
}

/** `catch` لقراءة اختيارية: الانقطاع يعني «بلا» وما سواه (إشارات Next الديناميكية) يمرّ. */
export function ignoreOutage(error: unknown): null {
  if (error instanceof BackendUnavailableError) return null;
  throw error;
}

/** يعلّم وعدًا بدأ مبكرًا «معالَجًا»: إن رفض ولم يصل إليه `await` (لأن فرعًا سابقًا رمى أو حوّل)
    فلا تظهر «unhandled rejection». ومن ينتظر المرجَع يرى الرفض كما هو. */
export function markHandled<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  return promise;
}
