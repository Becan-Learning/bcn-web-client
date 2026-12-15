import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { RotatingWords } from "./_home/rotating-words";
import { SessionScene } from "./_home/session-scene";
import {
  HowItWorks,
  LandingFaq,
  Pricing,
  Proof,
  ThreePoints,
  TwoWayVoice,
} from "./_home/sections";
import {
  CaptureBand,
  Marked,
  PrimaryButton,
  Section,
} from "@/components/becan/kit";
import { PageShell, SiteHeader } from "@/components/becan/site-chrome";

/* Screen 4 — the landing page.

   The action is one on the whole page: «اختر مقررك مجانًا» ("Choose your
   course for free"). It repeats in amber in **four places**: the hero · the
   fourth card in the sentences grid · «كيف يعمل» ("How it works") · the
   capture strip. This deviates from «one amber button per screen», a
   deviation approved on explicit request — and the action is one, with one
   text, in all its places. */

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "Landing" });
  return { title: t("metadataTitle"), description: t("metadataDescription") };
}

export default async function Home(props: PageProps<"/[locale]">) {
  const { locale } = await props.params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Landing");
  /** The action text — one source so it does not diverge between two places. */
  const CTA = t("cta");

  /* «الأسعار» ("Prices") leads to the `/plans` page, not to a section on the
     landing page: the full comparison is there, and it handles plans
     failing to load with its own error state and retry. So the entry is
     fixed and does not vanish with the section, otherwise the way to the
     prices would disappear when the server stumbles for an hour and then
     returns. */
  const NAV = [
    { href: "/plans", label: t("pricingNav") },
    { href: "#how", label: t("howNav") },
  ];

  /* Four ways the student studies today that do not help them — they
     rotate after «كفاية مذاكرة».

     ⚠️ The emoji **violates `CLAUDE.md`** («ممنوع: إيموجي», "forbidden:
     emoji") and the acceptance criterion «صفر إيموجي» ("zero emoji") in
     this group's brief. It was added on explicit request on 2026-08-23,
     and is recorded as a deviation in docs/STATE.md.

     The chosen ones are symbols, not faces: faces at 60px pull the eye
     away from the word and read as a chat message, while a symbol stays a
     mark beside the word.

     Its position is after the word in the source, so it falls to its left
     in RTL — i.e. after it in reading order. */
  const WRONG_WAYS = [
    { word: t("wrong"), emoji: "❌" },
    { word: t("unclear"), emoji: "❓" },
    { word: t("wasteful"), emoji: "⏳" },
    { word: t("distracting"), emoji: "🌀" },
  ] as const;

  return (
    <PageShell withFooter>
      <SiteHeader nav={NAV} loginAsButton />

      <main>
        {/* Hero — the text at the start of the line and the session glimpse at its end */}
        <Section className="pt-10 pb-12 md:pt-14 xl:pb-16">
          <div className="grid items-center gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] xl:gap-12">
            <div>
              <h1 className="font-display text-4xl leading-tight font-bold text-ink md:text-5xl xl:text-6xl">
                <span className="block">{t("heroTitle")}</span>
                <RotatingWords words={WRONG_WAYS} />
              </h1>

              {/* The tagline used to dissolve: 18px in secondary gray under
                  a moving headline that draws the whole gaze. Now the
                  product name has the headline's weight and color, and the
                  description follows, separated by a thin walnut line —
                  so it reads as one line, not a footnote. */}
              {/* The wash is here, not in the headline: the headline is
                  served by the rotating words' colors, and there is one
                  wash per screen. */}
              {/* The wash extends 12px past its word on each side, so it
                  would creep onto the neighbors if no margin were left for
                  it. `mx-3` gives it room without changing the wash
                  itself — it is shared with other screens. */}
              <p className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2 text-xl md:text-2xl">
                <span className="font-display font-bold text-ink">{t("name")}</span>
                <span
                  aria-hidden="true"
                  className="h-6 w-px shrink-0 bg-warmth"
                />
                <span className="text-ink">
                  {t.rich("tutor", { word: (chunks) => <span className="mx-3 inline-block"><Marked>{chunks}</Marked></span> })}
                </span>
              </p>

              {/* The only action in the Hero */}
              <div className="mt-9">
                <PrimaryButton href="/courses" className="w-full sm:w-fit">
                  {CTA}
                </PrimaryButton>
              </div>
            </div>

            <SessionScene />
          </div>
        </Section>

        <ThreePoints cta={CTA} />
        <TwoWayVoice />
        <HowItWorks cta={CTA} />
        <Proof />
        <Pricing />
        <LandingFaq />

        <CaptureBand
          title={t("captureTitle")}
          body={t("captureBody")}
          cta={CTA}
          href="/courses"
        />
      </main>
    </PageShell>
  );
}
