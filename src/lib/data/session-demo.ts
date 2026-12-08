import type { Localized } from "@/i18n/localized";

/* محتوى الجلسة — منقول من docs/design-brief-session.md (الشاشة 7).

   الأرقام لاتينية لا هندية: البريف يكتبها ١٢٣ لكن CLAUDE.md يمنع
   الأرقام الهندية في الواجهة صراحةً، و design-reviewer يعدّها مخالفة.
   الشكل محفوظ والمضمون واحد.

   هذا محتوى ACCT 101 · الفصل 3، وهو الفصل الوحيد الذي يسمّيه
   البريف. يُستبدل هذا الملف بمصدر حقيقي حين يجهز خطّ المحتوى. */

export type Block =
  | { kind: "head"; text: Localized }
  | { kind: "item"; n: number; term: Localized; gloss: Localized; mark?: boolean }
  | { kind: "example"; text: Localized }
  | { kind: "penalty"; text: Localized };

/** السبورة — كل كتلة تظهر متزامنة مع نطقها. */
export const BOARD: Block[] = [
  { kind: "head", text: { ar: "الأصل: مورد تسيطر عليه المنشأة", en: "An asset: a resource controlled by the entity" } },
  { kind: "item", n: 1, term: { ar: "مورد", en: "Resource" }, gloss: { ar: "شيء له قيمة", en: "Something of value" } },
  {
    kind: "item",
    n: 2,
    term: { ar: "تسيطر عليه", en: "Controlled" },
    gloss: { ar: "ليس شرطًا أن تملكه", en: "You don’t have to own it" },
    mark: true,
  },
  { kind: "item", n: 3, term: { ar: "المنشأة", en: "Entity" }, gloss: { ar: "الشركة لا المالك", en: "The company, not its owner" } },
  { kind: "example", text: { ar: "مثال: سيارة مستأجرة تشغيليًا", en: "Example: a car under an operating lease" } },
  {
    kind: "penalty",
    text: { ar: "تكتب «تملكه» بدل «تسيطر عليه»", en: "Writing “owned” instead of “controlled”" },
  },
];

/* كل موضوع يحمل عدد كتل السبورة المرتبطة به. الأصفار مواضيع لم
   يجهز محتواها بعد، وتُعرض معطّلة بوسم صريح لا تُخفى ولا يُوعَد بها. */
export const TOPICS_META: { title: Localized; blocks: number }[] = [
  { title: { ar: "تعريف الأصل", en: "Defining an asset" }, blocks: 2 },
  { title: { ar: "الفرق بين السيطرة والملكية", en: "Control versus ownership" }, blocks: 4 },
  { title: { ar: "تصنيف الأصول", en: "Classifying assets" }, blocks: 0 },
  { title: { ar: "الأصول المتداولة", en: "Current assets" }, blocks: 0 },
  { title: { ar: "الأصول الثابتة", en: "Fixed assets" }, blocks: 0 },
  { title: { ar: "تعريف الخصم", en: "Defining a liability" }, blocks: 0 },
  { title: { ar: "الخصوم قصيرة الأجل", en: "Current liabilities" }, blocks: 0 },
  { title: { ar: "الخصوم طويلة الأجل", en: "Long-term liabilities" }, blocks: 0 },
  { title: { ar: "معادلة الميزانية", en: "The accounting equation" }, blocks: 0 },
  { title: { ar: "أثر العمليات على المعادلة", en: "How transactions affect the equation" }, blocks: 0 },
  { title: { ar: "أمثلة محلولة", en: "Worked examples" }, blocks: 0 },
  { title: { ar: "أخطاء الاختبار الشائعة", en: "Common exam mistakes" }, blocks: 0 },
];

/** السلايد المطابق لكل موضوع — تزامن حقيقي لا رقم ثابت. */
export const SLIDE_OF_TOPIC = [7, 8, 6, 6, 6, 5, 5, 5, 5, 9, 9, 9];
