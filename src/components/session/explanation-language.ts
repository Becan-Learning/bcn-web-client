import type { Availability } from "@/lib/courses/schema";

export type ExplanationLanguage = "Arabic" | "English";

/** لغة الشرح كما يعرفها المشغّل: تحدّد لغة المسرح واتجاهه، لا لغة الواجهة. */
export const sessionLang = (language: ExplanationLanguage) => (language === "Arabic" ? "ar" : "en");

export const EXPLANATION_LANGUAGE_KEY = "becan:explanation-language";
const CHANGE_EVENT = "becan:explanation-language-change";

/** لغات الفصل المتاحة (ADR 0019)، بترتيب ثابت (العربية أولًا) مهما كان ترتيب مفاتيح الخادم. */
export type AvailableLanguages = readonly [ExplanationLanguage, ...ExplanationLanguage[]];

/** لغات إتاحة الفصل (مفتاح بوتيرة واحدة على الأقل)، أو null حين لا شيء متاحًا: يُعرض «قريبًا» ولا تُفتح حصة. */
export function availableLanguages(availability: Availability): AvailableLanguages | null {
  const languages = (["Arabic", "English"] as const).filter((language) => (availability[language]?.length ?? 0) > 0);
  const [first, ...rest] = languages;
  return first ? [first, ...rest] : null;
}

/** لغة شرح هذا الفصل: وحيدة المتاحة إن كانت واحدة (مهما كانت لغة الواجهة والمحفوظ)، وإلا المحفوظ إن كان متاحًا هنا، وإلا لغة
    الواجهة إن كانت متاحة، وإلا أولى المتاحة. المحفوظ غير المتاح هنا يُتجاهل لهذا الفصل ولا يُمحى. */
export function resolveExplanationLanguage(
  stored: unknown,
  locale: string,
  available: AvailableLanguages,
): ExplanationLanguage {
  const [first, ...rest] = available;
  if (rest.length === 0) return first;
  if (stored === "Arabic" || stored === "English") {
    if (available.includes(stored)) return stored;
  }
  const own = locale === "en" ? "English" : "Arabic";
  return available.includes(own) ? own : first;
}

export function getExplanationLanguage(): ExplanationLanguage | null {
  try {
    const value = localStorage.getItem(EXPLANATION_LANGUAGE_KEY);
    return value === "Arabic" || value === "English" ? value : null;
  } catch {
    return null;
  }
}

export function setExplanationLanguage(value: ExplanationLanguage) {
  try {
    localStorage.setItem(EXPLANATION_LANGUAGE_KEY, value);
  } catch {
    /* التخزين محجوب — يبقى الاختيار في الجلسة الحالية. */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** لقطة الخادم بلا اختيار محفوظ؛ لغة الواجهة تمنع اختلاف الترطيب. */
export const getServerExplanationLanguage = () => null;

export function subscribeExplanationLanguage(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
}
