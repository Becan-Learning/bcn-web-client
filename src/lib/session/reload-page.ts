/* إعادة تحميل الصفحة: في ملف وحده ليستبدله الاختبار (jsdom لا يعيد التحميل). تُستعمل حين لا تشفى المحاولة الثانية في الصفحة نفسها (`needsPageReload`). */
export const reloadPage = () => window.location.reload();
