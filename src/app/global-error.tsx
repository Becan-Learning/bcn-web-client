"use client";

import { Component, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { elMessiri, ibmPlexSansArabic } from "./fonts";
import "@/styles/globals.css";
import { directionOf } from "@/i18n/direction";

/* An error that the layout itself (`[locale]/layout`) falls into, so neither `error.tsx` nor the language provider nor the header remains:
   this file replaces the root layout, so it carries `<html>` and `<body>` and the fonts and styles itself (like `not-found.tsx`)
   and shows the same `Error` message (in `global-error-content`). No `PageShell`, no header and no support button: they all need
   a provider or messages other than these.

   The language comes from the path in the browser (`/en` is English, anything else Arabic); and there is no request here to read from, so the server renders Arabic
   and it is corrected after mounting. The links are plain `<a>`, not `Link`: after a failure like this a full page load helps.

   The body loads only on a failure, and that load itself may fail (no connection, or a deployment that changed the chunk names): its failure would throw from here and the bare
   Next page or an empty body would appear. Hence `LastResort`: a message and a reload button that this file draws itself, while loading and when it fails
   (`ChunkBoundary`). Its text is fixed in both languages together (the language may not be known) and it is the only exception to «no fixed text in components»: there are no messages
   it can rely on, by virtue of its position, so it keeps the minimum that is understood. */

const Content = dynamic(() => import("./global-error-content").then((m) => m.GlobalErrorContent), { loading: () => <LastResort /> });

function LastResort() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col justify-center px-4 py-16 md:px-8 xl:px-10">
      <div className="max-w-measure">
        <h1 className="font-display text-3xl leading-tight font-bold text-ink">
          <span lang="ar" dir="rtl" className="block">تعذّر عرض الصفحة</span>
          <span lang="en" dir="ltr" className="mt-2 block">The page could not load</span>
        </h1>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-8 inline-flex h-14 w-full items-center justify-center gap-3 rounded-pill bg-pressable px-8 text-lg font-semibold text-on-pressable sm:w-fit"
        >
          <span lang="ar" dir="rtl">إعادة التحميل</span>
          <span aria-hidden="true">·</span>
          <span lang="en" dir="ltr">Reload</span>
        </button>
      </div>
    </main>
  );
}

/* A failure of the body's `import()` is thrown during rendering, so this boundary catches it and shows `LastResort` in its place. */
class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <LastResort /> : this.props.children;
  }
}

const subscribe = () => () => {};
const clientLocale = () => (window.location.pathname === "/en" || window.location.pathname.startsWith("/en/") ? "en" : "ar");

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale = useSyncExternalStore(subscribe, clientLocale, () => "ar" as const);
  return (
    <html
      lang={locale}
      dir={directionOf(locale)}
      className={`${ibmPlexSansArabic.variable} ${elMessiri.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ground font-sans">
        <ChunkBoundary>
          <Content locale={locale} error={error} reset={reset} />
        </ChunkBoundary>
      </body>
    </html>
  );
}
