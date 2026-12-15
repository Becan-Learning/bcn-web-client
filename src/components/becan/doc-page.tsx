import { getTranslations } from "next-intl/server";
import { Section } from "./kit";
import { PageShell, SiteHeader } from "./site-chrome";

/* Group C — the shell of the policy pages.

   One layout shared by all four: a title · the last-updated date visible at the top ·
   a side table of contents · text at a width of ≤ 74 characters.

   On mobile the table of contents is a box above the text, and on desktop a sticky column —
   one component with two classes, not two copies of the same list.

   Links to these pages are in the footer only, not in the main navigation:
   a student looks for them only when needed, and showing them at the top competes with what the student does need. */

export type DocSection = {
  id: string;
  title: string;
  body: React.ReactNode;
};

export async function DocPage({
  title,
  updated,
  lede,
  notice,
  sections,
}: {
  title: string;
  /** The last-updated date — visible at the top, a requirement of the brief */
  updated: string;
  lede?: string;
  notice?: React.ReactNode;
  sections: DocSection[];
}) {
  const t = await getTranslations("DocPage");
  return (
    <PageShell withFooter>
      <SiteHeader />

      <Section className="pt-10 pb-16 md:pt-14">
        {notice ? (
          <div className="mb-6 max-w-measure rounded-xl border border-line bg-surface-2 p-4">
            {notice}
          </div>
        ) : null}

        <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl">
          {title}
        </h1>

        <p className="mt-3 text-sm font-semibold text-ink-2">
          {t("updated", { updated })}
        </p>

        {lede ? (
          <p className="mt-4 max-w-measure leading-base text-ink-2">{lede}</p>
        ) : null}

        <div className="mt-10 md:grid md:grid-cols-[14rem_minmax(0,1fr)] md:items-start md:gap-10">
          <nav
            aria-label={t("contentsLabel")}
            className="rounded-xl border border-line p-4 md:sticky md:top-6 md:rounded-none md:border-0 md:p-0"
          >
            <p className="text-sm font-semibold text-ink-2">{t("contents")}</p>

            <ol className="mt-2 flex flex-col">
              {sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="flex min-h-11 items-center font-semibold text-ink md:text-ink-2"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-8 max-w-measure md:mt-0">
            {sections.map((s) => (
              <section key={s.id} className="mt-10 first:mt-0">
                {/* scroll-mt so the heading does not disappear under the offline bar when it appears */}
                <h2
                  id={s.id}
                  className="scroll-mt-20 text-xl font-bold text-ink md:text-2xl"
                >
                  {s.title}
                </h2>
                <div className="mt-3 flex flex-col gap-3">{s.body}</div>
              </section>
            ))}
          </div>
        </div>
      </Section>
    </PageShell>
  );
}

/** A paragraph inside a policy page — with the line height of Arabic text. */
export function P({ children }: { children: React.ReactNode }) {
  return <p className="leading-base text-ink-2">{children}</p>;
}

/** A bullet list — for rights and enumerated clauses. */
export function Points({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-2 ps-5 leading-base text-ink-2">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
