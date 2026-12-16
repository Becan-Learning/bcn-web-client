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
    expect(t("topicPosition", { number: "2", total: "5" })).toMatch(/2.*5/);
    expect(t("Slides.total", { count: 52, countLabel: "52" })).toContain("52");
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
      "minutesRemaining", "timeLeftBar", "timeLeftChip", "ended.time_up.title", "ended.time_up.hint", "ask.blocked.grant_spent", "ask.refused.grant_spent",
      "rotate", "rotateHint", "okay", "close", "topicOf", "openOutline", "lessonsShort", "sessionTimeLeft",
      "lessonAccessible", "lessonTitle", "lessonState.none", "lessonState.now", "lessonState.done",
      /* and what the screen with the slides always on it removed: hiding them, the slide picked apart from the feed, and the tap hint */
      "lessonTopicOf", "stageHint", "stageHintShort", "showChat",
      "Slides.enlarge", "Slides.hide", "Slides.forTopic", "Slides.fromChapter", "Slides.inTopic", "Slides.upNext", "Slides.showAll", "Slides.compactHint",
    ];
    for (const key of gone) expect(arKeys).not.toContain(key);
    expect(arKeys).toContain("ask.open");
  });
});
