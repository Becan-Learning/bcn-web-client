import { hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import { MessagesScope } from "./messages-scope";
import { routing } from "./routing";
import { pickMessages, type Scope } from "./segments";

/* يلفّ أبناء `layout.tsx` بمزوّد رسائل مقطعه (`segments.ts`).

   ⚠️ **اللغة من `params` لا من الطلب.** الصفحة والتخطيط قد يُرسمان مستقلّين، و`getMessages` بلا لغة تقرأ لغة الطلب
   من الترويسات فتجعل الصفحة الثابتة ديناميكية؛ بلغة صريحة لا تُقرأ ترويسة. وما يُقرأ من الخادم عبر
   `getTranslations` يبقى على الرسائل كلّها: التقطيع هنا لما يُشحن للمتصفّح وحده. */
export async function SegmentMessages({ scope, locale, children }: { scope: Scope; locale: string; children: React.ReactNode }) {
  /* لغة مجهولة (`/foo.bar`) يرميها التخطيط الجذري 404؛ هنا تأخذ الافتراضية كي لا يرمي هذا قبله. */
  const messages = pickMessages(await getMessages({ locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale }), scope);
  return <MessagesScope messages={messages}>{children}</MessagesScope>;
}
