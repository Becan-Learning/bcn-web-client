/* ما لا يزاحم أول رسم للصفحة ولا ترطيبها: يُنفَّذ حين يفرغ الخيط، ولا يُنفَّذ أصلًا إن طلب المتصفح توفير البيانات. */

/** احتياطي سفاري (لا `requestIdleCallback` فيه): بعد الترطيب بقليل */
const FALLBACK_DELAY_MS = 1_500;
/** أبعد ما يُؤخَّر إليه التنفيذ إن بقي الخيط مشغولًا */
const IDLE_TIMEOUT_MS = 3_000;

/** هل يطلب المتصفح توفير البيانات؟ التسخين يُترك وطريق الضغط يعمل بدونه. */
export function dataSaverOn(): boolean {
  const connection = (typeof navigator === "undefined" ? undefined : navigator) as (Navigator & { connection?: { saveData?: boolean } }) | undefined;
  return connection?.connection?.saveData === true;
}

/** ينفّذ `task` وقت الفراغ؛ الدالة المعادة تلغيه إن لم يبدأ. */
export function whenIdle(task: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const handle = requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(handle);
  }
  const handle = setTimeout(task, FALLBACK_DELAY_MS);
  return () => clearTimeout(handle);
}
