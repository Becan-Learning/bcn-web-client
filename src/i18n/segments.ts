import type messages from "../../messages/ar.json";

/* Which namespaces (`Namespace`) of `messages/` reach the browser, and at which segment.

   A `NextIntlClientProvider` without `messages` used to ship the whole file in the payload of every page (about 77KB for Arabic). Server
   components need nothing from it: they read with `getTranslations` and send rendered text. So only what a **client component**
   that may render under the segment reads is shipped.

   - `[locale]` is the provider of the root layout (`[locale]/layout.tsx`): what every page needs (the header, the language switcher and the offline bar), the
     error screen `error.tsx` and the 404 screen `[locale]/not-found.tsx`. What a client component imported by this layout reads is counted here too.
   - The root 404 (`app/not-found.tsx`) and its own provider live outside `[locale]`: its list is `ROOT_NOT_FOUND_NAMESPACES` below.
   - Anything else is a segment with a `layout.tsx` that wraps its children in `<SegmentMessages scope="…">`, so its provider carries **the segment itself and everything
     above it** (a nested provider replaces its parent's messages and does not merge them). So the list here holds the segment's **additions** over its parent.
   - The key is the segment's path from `src/app`, exactly as in the folder (brackets included).

   **Do not edit this list by guessing.** `segment-messages.test.ts` walks the imports from every route file through the client
   components and fails in both directions: a namespace a client reads but that was not declared (the raw key shows or it throws), and a declared namespace nobody reads
   (shipped for nothing). When a client component starts reading a new namespace: declare it in the lowest segment that covers all the routes it renders on,
   and if that segment has no `layout.tsx`, create one with a `SegmentMessages` line as in `sign-in/layout.tsx`; if it has a layout, wrap
   `children` in it with `SegmentMessages` and do not create a second one (the layout may run on the server before that, but a client component rendered
   by the layout itself sits above its provider and takes its parent's messages). */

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

/* What the client components read in the root 404 screen: all of `[locale]` except `Error` (only `error.tsx` reads it). Next renders the 404
   inside the tree of every page (always in Arabic), so these messages ship with every page, even an English one; so only what its elements actually read goes in.
   The test computes it from the imports in both directions (`segment-messages.test.ts`). */
export const ROOT_NOT_FOUND_NAMESPACES = ["Brand", "LanguageSwitcher", "NotFound", "OfflineBar", "SiteFooter", "SiteHeader", "SupportButton"] as const satisfies readonly Namespace[];

/** All the namespaces of a segment: its own additions and those of every declared segment above it. */
export function namespacesOf(scope: Scope): Namespace[] {
  const parts = scope.split("/");
  const out = new Set<Namespace>();
  for (let i = 1; i <= parts.length; i++) {
    const own = (SEGMENT_NAMESPACES as Record<string, readonly Namespace[]>)[parts.slice(0, i).join("/")];
    if (own) for (const ns of own) out.add(ns);
  }
  return [...out];
}

/** From the full messages, only the listed namespaces remain. */
export function pickNamespaces(all: Messages, namespaces: readonly Namespace[]): Partial<Messages> {
  const picked: Partial<Messages> = {};
  for (const ns of namespaces) Object.assign(picked, { [ns]: all[ns] });
  return picked;
}

/** From the full messages, only what the segment carries remains (see above). */
export function pickMessages(all: Messages, scope: Scope): Partial<Messages> {
  return pickNamespaces(all, namespacesOf(scope));
}
