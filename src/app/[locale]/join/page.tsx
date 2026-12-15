import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { BecanFace } from "@/components/becan/becan-face";
import { TypedHeadline } from "@/components/becan/typed-headline";
import { JoinForm } from "./join-form";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";
import { getInstitutions } from "@/lib/courses/catalog";

export async function generateMetadata({ params }: PageProps<"/[locale]/join">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Join" });
  return { title: t("metadataTitle"), description: t("metadataDescription") };
}

export default async function JoinPage(props: PageProps<"/[locale]/join">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Join");
  const [headlinePrefix, headlineWord, headlineSuffix] = t.markup("title", {
    word: (chunks) => `\0${chunks}\0`,
  }).split("\0");

  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v)?.trim() || "";

  const course = one(sp.course);
  const chapter = one(sp.chapter);
  const next = one(sp.next);
  const google = one(sp.method) === "google";
  const institutions = await getInstitutions();

  /* The context line is mandatory in the brief — it stays visible even with no parameters,
     so a student who lands directly knows what signing up opens for them. */
  const unlocks = [course, chapter && t("chapter", { chapter })]
    .filter(Boolean)
    .join(" · ");

  return (
    <PageShell withFooter>
      <SiteHeader minimal />

      {/* A centered card on desktop, not a column stretching the page width:
          the screen is one short task, and the card confines it so the eye is not scattered
          in the empty space around it. On mobile the card border drops — a
          narrow screen confines it already, and a frame inside a frame is padding. */}
      <main className="flex flex-1 items-center justify-center px-4 py-10 md:px-8 md:py-14">
        <div className="w-full max-w-[27rem] md:rounded-xl md:border md:border-line md:bg-surface md:p-8 md:shadow-soft">
          <div className="flex items-center gap-3">
            <BecanFace className="w-20 shrink-0" />
            {/* One line that does not wrap: the card is narrow and the title is two words,
                so wrapping would split them for no reason. */}
            <TypedHeadline
              size="card"
              prefix={headlinePrefix.trimEnd()}
              word={headlineWord} suffix={headlineSuffix}
              className="mt-0 min-w-0"
            />
          </div>

          <p className="mt-5 rounded-xl border border-aubergine-mid bg-tint-aubergine px-4 py-3 text-ink">
            {unlocks ? (
              <>
                <span className="font-semibold">{t.rich("unlocks", { unlocks, context: (chunks) => <span dir="auto">{chunks}</span> })}</span>
              </>
            ) : (
              <span className="font-semibold">
                {t("unlocksDefault")}</span>
            )}
          </p>

          <JoinForm
            next={next}
            institutions={institutions}
            initialGoogle={google}
            noAccountNotice={google && one(sp.notice) === "no-account"}
            oauthError={one(sp.error)}
          />
        </div>
      </main>
    </PageShell>
  );
}
