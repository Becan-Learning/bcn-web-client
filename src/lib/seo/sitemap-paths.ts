/* صفحات الموقع التي يفتحها الزائر بلا دخول وتصلح وجهةً في نتائج البحث. المسار بلا بادئة لغة؛ `/` اللاندينج.
   يحرسها `sitemap-paths.test.ts`: لكل مسار صفحةٌ حقيقية، وكل صفحة ثابتة في `scripts/check-static.mjs`
   إمّا هنا وإمّا في `EXCLUDED_STATIC` بسبب مكتوب. */
export const SITEMAP_PATHS = [
  "/",
  "/contact",
  "/cookies",
  "/courses",
  "/faq",
  "/plans",
  "/privacy",
  "/refunds",
  "/request",
  "/terms",
] as const;

/* ثابتة لكنها ليست وجهات: لا تدخل الخريطة. */
export const EXCLUDED_STATIC = {
  "/maintenance": "شاشة صيانة تُعرض عند الحاجة لا صفحة تُقصد",
  "/status": "حالة الخدمة لحظية فلا تُفهرَس",
  "/request/sent": "شاشة ما بعد إرسال النموذج",
} as const;

/* ما يُمنع على الزاحف في `robots.ts`: ما يتطلّب دخولًا أو يخصّ الدفع. بلا بادئة لغة؛ المطابقة بالبادئة، فـ`/settings` بلا شرطة
   أخيرة يشمل صفحة الإعدادات الرئيسة، و`/checkout` يشمل `/checkout/result`. هنا لا في `robots.ts` ليمنع الحارس دخول أيٍّ منها الخريطة. */
export const PRIVATE_PREFIXES = ["/home", "/session/", "/settings", "/checkout"] as const;
