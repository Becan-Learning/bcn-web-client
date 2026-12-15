import type { Availability } from "@/lib/courses/schema";

export type ExplanationLanguage = "Arabic" | "English";

/** The Explanation language as the player knows it: it decides the stage's language and direction, not the interface language. */
export const sessionLang = (language: ExplanationLanguage) => (language === "Arabic" ? "ar" : "en");

export const EXPLANATION_LANGUAGE_KEY = "becan:explanation-language";
const CHANGE_EVENT = "becan:explanation-language-change";

/** The languages the Chapter has available (ADR 0019), in a fixed order (Arabic first) whatever the order of the server's keys. */
export type AvailableLanguages = readonly [ExplanationLanguage, ...ExplanationLanguage[]];

/** The languages of the Chapter's Availability (a key with at least one Pace), or null when nothing is available: «قريبًا» (Coming soon) is shown and no session is opened. */
export function availableLanguages(availability: Availability): AvailableLanguages | null {
  const languages = (["Arabic", "English"] as const).filter((language) => (availability[language]?.length ?? 0) > 0);
  const [first, ...rest] = languages;
  return first ? [first, ...rest] : null;
}

/** The Explanation language of this Chapter: the only available one if there is exactly one (whatever the interface language and the stored choice), otherwise the stored
    one if it is available here, otherwise the interface language if it is available, otherwise the first available. A stored choice that is not available here is ignored for this Chapter and not erased. */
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
    /* Storage is blocked: the choice lasts for the current session only. */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The server snapshot has no stored choice; the interface language prevents a hydration mismatch. */
export const getServerExplanationLanguage = () => null;

export function subscribeExplanationLanguage(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
}
