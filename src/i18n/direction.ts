/** اتجاه الكتابة للغة: العربية من اليمين وما سواها من اليسار. لغة الواجهة (`useLocale`) ولغة الشرح (`Lang`) تأخذانه من هنا وحده. */
export function directionOf(language: string): "rtl" | "ltr" {
  return language === "ar" ? "rtl" : "ltr";
}
