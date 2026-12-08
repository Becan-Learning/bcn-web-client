import type messages from "../../messages/ar.json";

/* أيّ فضاءات أسماء (`Namespace`) من `messages/` تصل المتصفّح، وعند أيّ مقطع.

   مزوّد `NextIntlClientProvider` بلا `messages` كان يشحن الملف كلّه في حمولة كل صفحة (نحو 77KB للعربية). ومكوّنات
   الخادم لا تحتاج شيئًا منه: تقرأ بـ`getTranslations` وترسل نصًّا مرسومًا. فلا يُشحن إلا ما يقرؤه **مكوّن عميل**
   قد يُرسَم تحت المقطع.

   - `[locale]` مزوّد التخطيط الجذري (`[locale]/layout.tsx`): ما يلزم كل صفحة (الرأس ومبدّل اللغة وشريط الانقطاع) وشاشة
     الخطأ `error.tsx` وشاشة الـ404 `[locale]/not-found.tsx`. ما يقرؤه مكوّنٌ عميل يستورده هذا التخطيط يُحسب هنا أيضًا.
   - الـ404 الجذرية (`app/not-found.tsx`) ومزوّدها الخاص خارج `[locale]`: قائمتها `ROOT_NOT_FOUND_NAMESPACES` أدناه.
   - ما سواه مقطع له `layout.tsx` يلفّ أبناءه بـ`<SegmentMessages scope="…">`، فيحمل مزوّده **المقطع نفسه وكل
     ما فوقه** (المزوّد المتداخل يستبدل رسائل أبيه ولا يدمجها). فالقائمة هنا **إضافات** المقطع فوق أبيه.
   - المفتاح مسار المقطع من `src/app`، كما هو في المجلّد (بأقواسه).

   **لا تعدّل هذه القائمة بالتخمين.** `segment-messages.test.ts` يمشي على الاستيرادات من كل ملف مسار عبر مكوّنات
   العميل ويفشل في الاتجاهين: فضاء يقرؤه عميلٌ ولم يُعلَن (يظهر المفتاح الخام أو يرمي)، وفضاء مُعلَن ولا يقرؤه أحد
   (يُشحن بلا فائدة). حين يبدأ مكوّن عميل بقراءة فضاء جديد: أعلنه في أخفض مقطع يغطّي كل المسارات التي يُرسَم عليها،
   وإن لم يكن لذلك المقطع `layout.tsx` فأنشئه بسطر `SegmentMessages` كما في `sign-in/layout.tsx`؛ وإن كان له تخطيط فلُفَّ
   `children` فيه بـ`SegmentMessages` ولا تُنشئ ثانيًا (يجوز أن يعمل التخطيط خادميًّا قبل ذلك، لكن مكوّنًا عميلًا يرسمه
   التخطيط نفسه يقع فوق مزوّده فيأخذ رسائل أبيه). */

export type Namespace = keyof typeof messages;
export type Messages = typeof messages;

export const SEGMENT_NAMESPACES = {
  "[locale]": ["Brand", "Error", "LanguageSwitcher", "NotFound", "OfflineBar", "SiteFooter", "SiteHeader", "SupportButton"],
  "[locale]/c/[code]": ["Course", "Quota"],
  "[locale]/checkout": ["Checkout"],
  "[locale]/contact": ["Contact"],
  "[locale]/courses": ["Courses"],
  "[locale]/faq": ["Faq"],
  "[locale]/forgot-password": ["Auth", "ForgotPassword"],
  "[locale]/join": ["Auth", "Join"],
  "[locale]/request": ["Request"],
  "[locale]/reset-password": ["Auth", "ResetPassword"],
  "[locale]/session/[code]/[n]": ["Quota", "Session"],
  "[locale]/settings": ["Auth", "Settings"],
  "[locale]/sign-in": ["Auth", "SignIn"],
  "[locale]/two-factor": ["Auth", "TwoFactor"],
  "[locale]/verify-email": ["Auth", "VerifyEmail"],
} as const satisfies Record<string, readonly Namespace[]>;

export type Scope = keyof typeof SEGMENT_NAMESPACES;

/* ما تقرؤه مكوّنات العميل في شاشة الـ404 الجذرية: `[locale]` كلّه إلا `Error` (تقرؤه `error.tsx` وحدها). الـ404 ترسمها Next
   داخل شجرة كل صفحة (بالعربية دائمًا) فتُشحن هذه الرسائل مع كل صفحة ولو بالإنجليزية؛ فلا يدخلها إلا ما يقرؤه عنصرها فعلًا.
   الاختبار يحسبها من الاستيرادات في الاتجاهين (`segment-messages.test.ts`). */
export const ROOT_NOT_FOUND_NAMESPACES = ["Brand", "LanguageSwitcher", "NotFound", "OfflineBar", "SiteFooter", "SiteHeader", "SupportButton"] as const satisfies readonly Namespace[];

/** فضاءات أسماء المقطع كلّها: إضافاته وإضافات كل مقطع معلَن فوقه. */
export function namespacesOf(scope: Scope): Namespace[] {
  const parts = scope.split("/");
  const out = new Set<Namespace>();
  for (let i = 1; i <= parts.length; i++) {
    const own = (SEGMENT_NAMESPACES as Record<string, readonly Namespace[]>)[parts.slice(0, i).join("/")];
    if (own) for (const ns of own) out.add(ns);
  }
  return [...out];
}

/** من الرسائل الكاملة لا يبقى إلا الفضاءات المذكورة. */
export function pickNamespaces(all: Messages, namespaces: readonly Namespace[]): Partial<Messages> {
  const picked: Partial<Messages> = {};
  for (const ns of namespaces) Object.assign(picked, { [ns]: all[ns] });
  return picked;
}

/** من الرسائل الكاملة لا يبقى إلا ما يحمله المقطع (انظر أعلاه). */
export function pickMessages(all: Messages, scope: Scope): Partial<Messages> {
  return pickNamespaces(all, namespacesOf(scope));
}
