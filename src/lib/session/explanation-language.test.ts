import { afterEach, describe, expect, it, vi } from "vitest";
import {
  availableLanguages,
  EXPLANATION_LANGUAGE_KEY,
  getExplanationLanguage,
  getServerExplanationLanguage,
  sessionLang,
  resolveExplanationLanguage,
  setExplanationLanguage,
  subscribeExplanationLanguage,
} from "./explanation-language";

afterEach(() => vi.unstubAllGlobals());

const BOTH = ["Arabic", "English"] as const;
const ARABIC = ["Arabic"] as const;
const ENGLISH = ["English"] as const;

describe("explanation language defaults", () => {
  it.each([
    [null, "ar", "Arabic"],
    [null, "en", "English"],
    ["Arabic", "en", "Arabic"],
    ["English", "ar", "English"],
    ["ar", "en", "English"],
    ["invalid", "ar", "Arabic"],
  ])("resolves stored %s in interface %s to %s", (stored, locale, expected) => {
    expect(resolveExplanationLanguage(stored, locale, BOTH)).toBe(expected);
  });

  it("keeps the hydration snapshot independent of browser storage", () => {
    vi.stubGlobal("localStorage", { getItem: () => "English" });
    expect(getServerExplanationLanguage()).toBeNull();
    expect(resolveExplanationLanguage(getServerExplanationLanguage(), "ar", BOTH)).toBe("Arabic");
    expect(getExplanationLanguage()).toBe("English");
  });

  it.each([null, "Arabic", "English", "invalid"])("validates persisted %s", (value) => {
    const getItem = vi.fn(() => value);
    vi.stubGlobal("localStorage", { getItem });
    expect(getExplanationLanguage()).toBe(value === "invalid" ? null : value);
    expect(getItem).toHaveBeenCalledWith(EXPLANATION_LANGUAGE_KEY);
  });

  it("falls back to the interface when storage is blocked", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    expect(getExplanationLanguage()).toBeNull();
    expect(resolveExplanationLanguage(getExplanationLanguage(), "en", BOTH)).toBe("English");
  });

  it.each([false, true])("notifies same-tab and cross-tab changes with blocked storage %s", (blocked) => {
    const target = new EventTarget();
    const setItem = vi.fn(() => { if (blocked) throw new Error("blocked"); });
    vi.stubGlobal("window", target);
    vi.stubGlobal("localStorage", { setItem });
    const notify = vi.fn();
    const unsubscribe = subscribeExplanationLanguage(notify);
    setExplanationLanguage("English");
    expect(setItem).toHaveBeenCalledWith(EXPLANATION_LANGUAGE_KEY, "English");
    expect(notify).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(2);
    unsubscribe();
    setExplanationLanguage("Arabic");
    target.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(2);
  });
});

describe("session language", () => {
  it.each(["ar", "en"])("follows the explanation independently of interface %s", (locale) => {
    expect(sessionLang(resolveExplanationLanguage("Arabic", locale, BOTH))).toBe("ar");
    expect(sessionLang(resolveExplanationLanguage("English", locale, BOTH))).toBe("en");
  });
});

describe("the languages a Chapter offers (ADR 0019)", () => {
  it.each([
    ["Arabic only, whatever the interface", "en", null, ARABIC, "Arabic"],
    ["Arabic only, whatever is stored", "ar", "English", ARABIC, "Arabic"],
    ["Arabic only, the same stored", "en", "Arabic", ARABIC, "Arabic"],
    ["English only, whatever the interface", "ar", null, ENGLISH, "English"],
    ["English only, whatever is stored", "ar", "Arabic", ENGLISH, "English"],
    ["two languages without a stored choice follow the interface (ar)", "ar", null, BOTH, "Arabic"],
    ["two languages without a stored choice follow the interface (en)", "en", null, BOTH, "English"],
    ["two languages with a stored choice follow it", "ar", "English", BOTH, "English"],
    ["two languages with an unreadable stored choice follow the interface", "en", "fr", BOTH, "English"],
  ] as const)("%s", (_name, locale, stored, available, expected) => {
    expect(resolveExplanationLanguage(stored, locale, available)).toBe(expected);
  });

  it("lists the languages of the availability in a fixed order, only those with a Pace", () => {
    expect(availableLanguages({ Arabic: ["standard", "revision"] })).toEqual(["Arabic"]);
    expect(availableLanguages({ English: ["standard"], Arabic: ["standard"] })).toEqual(["Arabic", "English"]);
    expect(availableLanguages({ Arabic: [], English: ["standard"] })).toEqual(["English"]);
  });

  it("reads nothing available as null", () => {
    expect(availableLanguages({})).toBeNull();
    expect(availableLanguages({ Arabic: [] })).toBeNull();
  });
});
