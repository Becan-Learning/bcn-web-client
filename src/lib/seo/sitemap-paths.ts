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
