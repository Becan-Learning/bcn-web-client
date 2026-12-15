import { hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import { MessagesScope } from "./messages-scope";
import { routing } from "./routing";
import { pickMessages, type Scope } from "./segments";

/* Wraps the children of `layout.tsx` with the messages provider of their segment (`segments.ts`).

   ⚠️ **The locale comes from `params`, not from the request.** The page and the layout may render independently, and `getMessages` without a locale reads the request locale
   from the headers, which makes a static page dynamic; with an explicit locale no header is read. What is read on the server through
   `getTranslations` still uses all the messages: the splitting here applies only to what is shipped to the browser. */
export async function SegmentMessages({ scope, locale, children }: { scope: Scope; locale: string; children: React.ReactNode }) {
  /* An unknown locale (`/foo.bar`) is thrown as a 404 by the root layout; here it takes the default so this component does not throw before it. */
  const messages = pickMessages(await getMessages({ locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale }), scope);
  return <MessagesScope messages={messages}>{children}</MessagesScope>;
}
