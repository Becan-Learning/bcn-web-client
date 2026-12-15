"use client";

import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/i18n/localized";
import { useId, useState } from "react";
import { Link } from "@/i18n/navigation";
import { SearchIcon } from "@/components/becan/icons";
import { FaqItem } from "@/components/becan/faq-item";
import { FAQ } from "@/lib/data/faq";

/* H1 — frequently asked questions.

   **A search on top and collapsible sections**. The search filters
   questions and answers together: the student types «ميكروفون»
   ("microphone"), not the question's title, and the word is in the answer,
   not in the question.

   The collapsing uses the native `<details>`: it opens without JavaScript,
   the browser searches inside it with Ctrl+F, and a screen reader is told
   its state without attributes we add.

   And when the search filters, all the results are opened: the student
   searched for an answer, not for a list of titles to open one by one. */

const normalize = (v: string) =>
  v
    .toLowerCase()
    /* Diacritics and tatweel are dropped, and the alef in its forms is
       unified — otherwise searching «الاشتراك» would fail for someone who
       typed «الإشتراك». */
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");

/* Correct Arabic counting instead of «1 سؤال» ("1 question") — following the `countLabel` pattern in the catalog. */

export function FaqView() {
  const t = useTranslations("Faq.Search");
  const locale = useLocale();
  const uid = useId();
  const [query, setQuery] = useState("");

  const q = normalize(query.trim());
  const filtering = q.length > 0;

  const groups = FAQ.map((g) => ({
    ...g,
    questions: filtering
      ? g.questions.filter((item) =>
        normalize(localize(item.q, locale) + " " + item.a.map((line) => localize(line, locale)).join(" ")).includes(q),
      )
      : g.questions,
  })).filter((g) => g.questions.length > 0);

  const hits = groups.reduce((n, g) => n + g.questions.length, 0);

  return (
    <div>
      {/* ————— Search ————— */}
      <div className="relative max-w-measure">
        <label htmlFor={`${uid}-q`} className="sr-only">
          {t("label")}</label>
        <input
          id={`${uid}-q`}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("placeholder")}
          className="h-14 w-full rounded-pill border border-aubergine-deep bg-surface ps-14 pe-5 text-ink shadow-soft placeholder:text-ink-2"
        />
        <span className="pointer-events-none absolute inset-y-0 start-5 flex items-center text-ink-2">
          <SearchIcon className="h-5 w-5" />
        </span>
      </div>

      {filtering ? (
        <p role="status" aria-live="polite" className="mt-3 text-sm text-ink-2">
          {t("hits", { count: hits, countLabel: String(hits) })}
        </p>
      ) : null}

      {/* ————— Sections ————— */}
      {hits === 0 ? (
        <div className="mt-8 max-w-measure rounded-xl bg-tint-amber p-5">
          <p className="font-semibold text-ink">{t("emptyTitle")}</p>
          <p className="mt-2 leading-base text-ink-2">
            {t.rich("emptyBody", { contact: (chunks) => <Link href="/contact" className="font-semibold text-pressable underline underline-offset-4">{chunks}</Link> })}
          </p>
        </div>
      ) : (
        <div className="mt-10 flex max-w-measure flex-col gap-10">
          {groups.map((g) => (
            <section key={g.id}>
              <h2 className="text-sm font-semibold text-ink-2">{localize(g.title, locale)}</h2>

              <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface">
                {g.questions.map((item) => (
                  <FaqItem key={item.q.ar} item={item} open={filtering} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
