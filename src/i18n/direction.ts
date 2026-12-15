/** Writing direction of a language: Arabic is right-to-left and everything else is left-to-right. The interface language (`useLocale`) and the Explanation language (`Lang`) take it from here only. */
export function directionOf(language: string): "rtl" | "ltr" {
  return language === "ar" ? "rtl" : "ltr";
}
