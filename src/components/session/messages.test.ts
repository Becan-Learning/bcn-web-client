import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

/* Messages are tested without rendering: the count branches and the rich tags are real translation boundaries. */
describe("session messages", () => {
  it.each(["ar", "en"] as const)("formats the duration plural and content isolation tag in %s", (locale) => {
    const messages = locale === "ar" ? ar : en;
    const t = createTranslator({ locale, messages, namespace: "Session" });
    const estimate = (chunks: string) => `<bdi>${chunks}</bdi>`;
    expect(t.markup("duration", { count: 25, countLabel: "25", estimate })).toContain("<bdi>~25</bdi>");
    expect(t("nextLesson", { lesson: "Control السيطرة" })).toContain("Control السيطرة");
    expect(t("lessonTopicOf", { lesson: "1", number: "2", total: "5" })).toMatch(/1.*2.*5/);
    const n = (chunks: string) => `<b>${chunks}</b>`;
    expect(t.markup("timeLeftBar", { count: 12, countLabel: "12", n })).toContain("<b>");
    expect(t.markup("timeLeftChip", { count: 12, countLabel: "12", n })).toContain("12");
  });

  it("keeps the Session keys the same in both languages, with no key left from the two-button bar", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value !== null && typeof value === "object"
        ? Object.entries(value).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix.slice(0, -1)];
    const [arKeys, enKeys] = [keys(ar.Session), keys(en.Session)];
    expect(arKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
    expect(enKeys.filter((k) => !arKeys.includes(k))).toEqual([]);
    /* What the new session design removed: the two-sided bar, the screen-heart alert, and the old outline headings */
    const gone = [
      "typeQuestion", "chatShort", "ask.voice.short",
      "rotate", "rotateHint", "okay", "close", "topicOf", "openOutline", "lessonsShort", "sessionTimeLeft",
      "lessonAccessible", "lessonTitle", "lessonState.none", "lessonState.now", "lessonState.done",
    ];
    for (const key of gone) expect(arKeys).not.toContain(key);
    expect(arKeys).toContain("ask.open");
  });
});
