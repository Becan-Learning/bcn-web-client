import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

/* الرسائل تُختبر بلا رسم: فروع العدد والوسوم الغنية حدود ترجمة فعلية. */
describe("session messages", () => {
  it.each(["ar", "en"] as const)("formats the duration plural and content isolation tag in %s", (locale) => {
    const messages = locale === "ar" ? ar : en;
    const t = createTranslator({ locale, messages, namespace: "Session" });
    const estimate = (chunks: string) => `<bdi>${chunks}</bdi>`;
    expect(t.markup("duration", { count: 25, countLabel: "25", estimate })).toContain("<bdi>~25</bdi>");
    expect(t("nextLesson", { lesson: "Control السيطرة" })).toContain("Control السيطرة");
    expect(t("topicOf", { number: "2", total: "5" })).toMatch(/2.*5/);
  });
});
