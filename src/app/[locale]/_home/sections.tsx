import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  ArrowForward,
  BadgeCheckIcon,
  LayersIcon,
  MicIcon,
  PlayIcon,
  SearchIcon,
  SmileChatIcon,
  SparkIcon,
  StarIcon,
  Waveform,
} from "@/components/becan/icons";
import { PrimaryButton, QuietLink, Section } from "@/components/becan/kit";
import { BecanMorph } from "@/components/becan/becan-morph";
import { getPlans } from "@/lib/plans/server";
import { PlanCard } from "@/components/becan/plan-card";
import { FAQ } from "@/lib/data/faq";
import { FaqItem } from "@/components/becan/faq-item";

/* Landing sections — screen 4 in docs/design-brief.md.

   Two governing rules from the brief apply to everything below:
   no mention of the coverage scope, and no claim of comprehensiveness. */

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-3xl leading-tight font-bold text-ink md:text-4xl xl:text-5xl">
      {children}
    </h2>
  );
}

/* ————— Three sentences under the Hero —————
   Each one is a short claim with its reason underneath. No marketing
   headlines without a measurable meaning: «ما يخرف» ("doesn't make things
   up") is a claim, and «مدرَّب على مقررك» ("trained on your course") is
   its reason.

   Opaque surfaces as requested, and the word is the largest element on
   them and the one with the highest contrast: white on aubergine and dark
   olive. Its legibility never came from the surface but from the faint
   stamp that sat behind it — that was removed, and the light disc now
   carries the icon above the word, not under it. */

/* The card responds to the pointer: it rises with a shadow and its icon
   disc grows. One motion, driven by a user action, not a cycle that runs
   by itself.

   **Two squares per row on mobile** (2×2), not a single column: a column
   turns the three into a long strip to scroll, while the grid shows them
   all at once.

   **The fourth is an action, not a claim**: an amber card that completes
   the grid and leads to course selection. With it the square is complete —
   three claims and a way out of them.

   ⚠️ With it the amber action comes back in **four places** on the landing
   page (hero · this card · how it works · the capture strip), a deviation
   from «one amber button per screen» recorded in docs/STATE.md (deviation 11). It was
   added on explicit request — and the action is one, with one text, in all
   its places.

   Sizes shrink on mobile: the disc is 48px instead of 64, and the word is
   24px instead of 48 — otherwise the card would overflow half of a 390px
   width. */

export async function ThreePoints({ cta }: { cta: string }) {
  const t = await getTranslations("Landing.Sections");
  const POINTS = [
    {
      claim: t("understandClaim"),
      why: t("understandWhy"),
      Icon: SmileChatIcon,
      fill: "bg-aubergine-base",
      edge: "border-aubergine-mid",
      mark: "bg-aubergine-tint text-aubergine-base",
      body: "text-aubergine-tint",
    },
    {
      claim: t("groundedClaim"),
      why: t("groundedWhy"),
      Icon: BadgeCheckIcon,
      fill: "bg-aubergine-deep",
      edge: "border-aubergine-mid",
      mark: "bg-tint-walnut text-warmth",
      body: "text-aubergine-tint",
    },
    {
      claim: t("easyClaim"),
      why: t("easyWhy"),
      Icon: SparkIcon,
      fill: "bg-olive-dark",
      edge: "border-olive",
      mark: "bg-olive-tint text-olive-deep",
      body: "text-olive-soft",
    },
  ];
  return (
    <Section className="pt-4 pb-16 md:pb-20">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {POINTS.map(({ claim, why, Icon, fill, mark, edge, body }) => (
          <li
            key={claim}
            className={`group flex flex-col items-center rounded-xl border p-5 text-center transition-transform duration-300 ease-out hover:-translate-y-2 hover:shadow-lift md:p-8 ${fill} ${edge}`}
          >
            {/* The icon is a light disc on the opaque surface, not a stamp
                behind the text: the faint stamp sat under the word and
                reduced its legibility, and the word is the point. */}
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-pill transition-transform duration-300 ease-out group-hover:scale-110 md:h-16 md:w-16 ${mark}`}
            >
              <Icon className="h-6 w-6 md:h-8 md:w-8" />
            </span>

            {/* The word is the largest element on the card, white on the
                opaque surface, with nothing at all behind it. */}
            <h2 className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight text-on-dominant md:mt-6 md:text-4xl">
              {claim}
            </h2>
            <p className={`mt-2 leading-base md:mt-3 md:text-lg ${body}`}>
              {why}
            </p>
          </li>
        ))}

        {/* The fourth — the action */}
        <li>
          <Link
            href="/courses"
            className="group flex h-full flex-col items-center justify-center rounded-xl bg-pressable p-5 text-center text-on-pressable transition-transform duration-300 ease-out hover:-translate-y-2 hover:shadow-lift md:p-8"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-on-pressable/15 transition-transform duration-300 ease-out group-hover:scale-110 md:h-16 md:w-16">
              {/* The arrow points to the end of the line — left in RTL */}
              <ArrowForward className="h-6 w-6 md:h-8 md:w-8" />
            </span>

            <span className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight md:mt-6 md:text-4xl">
              {cta}
            </span>
            <span className="mt-2 leading-base md:mt-3 md:text-lg">
              {t("freeNote")}</span>
          </Link>
        </li>
      </ul>
    </Section>
  );
}

/* ————— Hears you and talks with you —————

   **A line, not a section**: no heading, no description, no cards. The
   sentence itself is the content, and the two icons say which half of it
   belongs to whom — the microphone for the student and the wave for Becan.
   A heading above it would make it a third section between two sections,
   and it is not that: it is a divider that states the most important
   thing that sets the product apart.

   **The only motion is an alternating emphasis**: the active half in its
   full color while the other dims — so the alternation reads as a
   two-way conversation without a drawing to explain it. The text itself
   never dims: the dimming is on the two icons alone, so the text keeps its
   full contrast.

   The wave is green `--live`, exactly as in the session bar — «يحدث الآن»
   ("happening now").

   CSS, not Motion: a motion that runs by itself with no event (docs/STATE.md,
   pitfall 14). And `prefers-reduced-motion` pins it to the first keyframe: both
   icons are visible, so nothing is lost. */

export async function TwoWayVoice() {
  const t = await getTranslations("Landing.Sections");
  return (
    <Section className="pb-16 md:pb-24">
      <div className="flex flex-col items-center justify-center gap-6 md:flex-row md:gap-12 xl:gap-16">
        {/* The logo turns into a face and back — first in the line, i.e. on its right in RTL */}
        <BecanMorph className="shrink-0 text-ink" />

        {/* Two lines, not one: the sentence is two opposing verbs, and a
            single line joining them would lose the contrast. `block` on
            each half forces the split at every width instead of leaving
            it to text wrapping. */}
        <p className="text-center font-display text-3xl leading-tight font-bold text-ink md:text-start md:text-4xl xl:text-5xl">
          {t.rich("voice", {
            hears: (chunks) => (
              <span className="flex items-center justify-center gap-3 md:justify-start">
                {/* The microphone does not mirror with direction */}
                <MicIcon
                  aria-hidden="true"
                  className="animate-voice-hear h-[0.9em] w-[0.9em] shrink-0 text-aubergine-mid"
                />
                {chunks}
              </span>
            ),
            speaks: (chunks) => (
              <span className="mt-2 flex items-center justify-center gap-3 md:justify-start">
                {chunks}
                <Waveform
                  className="animate-voice-talk h-[0.62em] shrink-0 text-live"
                  bars={9}
                />
              </span>
            ),
          })}
        </p>
      </div>
    </Section>
  );
}

/* ————— How it works —————
   The numbering is earned here, not decoration: the sequence itself is the
   information — you do not start the explanation before choosing the
   chapter. And a line under each step says what happens in it. */

export async function HowItWorks({ cta }: { cta: string }) {
  const t = await getTranslations("Landing.Sections");
  const STEPS = [
    {
      step: t("chooseCourse"),
      detail: t("chooseCourseDetail"),
      Icon: SearchIcon,
    },
    {
      step: t("chooseChapter"),
      detail: t("chooseChapterDetail"),
      Icon: LayersIcon,
    },
    {
      step: t("start"),
      detail: t("startDetail"),
      Icon: PlayIcon,
    },
  ];
  return (
    <section id="how" className="relative overflow-hidden bg-aubergine-deep">
      {/* Background drawing — a faint dot grid that gives the section depth
          without competing with the text. A radial gradient fades it at the
          edges so it does not end in a hard line. */}
      <span
        aria-hidden="true"
        className="dotgrid pointer-events-none absolute inset-0 opacity-[0.18]"
      />

      <div className="relative mx-auto w-full max-w-page px-4 py-16 md:px-8 md:py-20 xl:px-10">
        <h2 className="font-display text-3xl leading-tight font-bold text-on-dominant md:text-4xl xl:text-5xl">
          {t("howTitle")}</h2>

        <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
          {STEPS.map(({ step, detail, Icon }, i) => (
            <li key={step} className="relative flex gap-4 md:block">
              {/* The thread connecting the steps — it says they are a chain,
                  not three adjacent items. It disappears after the last one. */}
              {i < STEPS.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute start-6 top-14 bottom-[-2rem] w-px bg-aubergine-mid md:start-14 md:top-6 md:bottom-auto md:h-px md:w-[calc(100%-3.5rem)]"
                />
              ) : null}

              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-pill bg-aubergine-base text-on-dominant">
                <Icon />
              </span>

              <div className="md:mt-5">
                <p className="text-sm font-semibold text-aubergine-soft">
                  {t("stepNumber", { step: String(i + 1) })}
                </p>
                <h3 className="mt-1 text-xl font-bold text-on-dominant">
                  {step}
                </h3>
                <p className="mt-1.5 leading-base text-aubergine-tint">
                  {detail}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-10">
          <PrimaryButton href="/courses" className="w-full sm:w-fit">
            {cta}
          </PrimaryButton>
        </div>
      </div>
    </section>
  );
}

/* ————— Social proof —————

   Two columns: **the claim at the start of the line, and the testimonials
   flowing at its end**.

   **The number is the heading and its continuation**: there is no third
   heading line above them. `92%` followed by «من الطلاب قالوا…» ("of
   students said…") is one sentence, and it is the whole `h2` of the
   section — so a screen reader reads it as a sentence, not as a dangling
   number and a separate heading. The number grows to display size because
   it became the heading, not a number inside a paragraph.

   ————— Motion —————

   The quotes file explicitly forbids a **rotating carousel**: «الطالب لن
   ينتظر دورانه» ("the student will not wait for it to rotate"). That is an
   objection to hiding, not to motion — a carousel hides two cards to show
   one.

   What is implemented here is a **flow, not a rotation**: the whole list is
   visible and slides slowly (32s per cycle), so no card is hidden waiting
   for its turn and nothing is missed. It pauses on mouse hover so that
   what is chosen can be read.

   **The list is duplicated twice** and the offset is half its height:
   going back to zero lands on an identical frame, so the jump is not seen.

   **The gap is inside the card (`mb`), not between the two lists
   (`gap`)**: with the gap between them the height becomes `2H + G` while
   the repeat unit is `H + G`, so half of it does not equal the unit — and
   an 8px drift per cycle was measured. Moving it into the card made each
   list a self-contained unit with its own trailing gap, and the total is
   exactly `2H`.

   The second copy is `aria-hidden`, otherwise the screen reader would read
   each testimonial twice.

   **The fade at both edges is done with a mask, not a gradient over the
   cards**: a layer over them would block clicks on what is underneath,
   while the mask fades the pixels themselves.

   On mobile the flow stays but at a shorter height — and the two columns
   become two layers.

   The content and specifications are in `becan_testimonials.md`. */

const RATING = 4.12;

/** Five stars, filled proportionally rather than rounded.
    The cards have no stars, as the file requires: a star above a testimonial
    competes with its number. */
async function Stars({ value }: { value: number }) {
  const t = await getTranslations("Landing.Sections");
  const pct = (value / 5) * 100;
  return (
    <span
      className="relative inline-flex"
      role="img"
      aria-label={t("ratingLabel", { rating: String(value) })}
    >
      <span aria-hidden="true" className="inline-flex gap-1 text-line">
        {Array.from({ length: 5 }).map((_, i) => (
          <StarIcon key={i} className="h-6 w-6" />
        ))}
      </span>

      {/* `start-0` (a logical offset): the clipping starts at the start of the line in both directions */}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 start-0 overflow-hidden text-warmth"
        style={{ inlineSize: `${pct}%` }}
      >
        <span className="inline-flex gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <StarIcon key={i} className="h-6 w-6" />
          ))}
        </span>
      </span>
    </span>
  );
}

function VoiceCard({ voice }: { voice: { quote: string; fill: string; stats?: { value: string; label: string }[]; note?: string } }) {
  return (
    <li className={`mb-4 rounded-xl p-6 ${voice.fill}`}>
      {/* No decorative quotation mark — the guillemets are part of the text */}
      <blockquote className="text-lg leading-base font-medium text-ink">
        «{voice.quote}»
      </blockquote>

      <div className="mt-5 border-t border-ink/10 pt-4">
        {voice.stats ? (
          <dl className="flex flex-wrap gap-x-6 gap-y-3">
            {voice.stats.map((s) => (
              <div key={s.label}>
                <dd className="font-display text-2xl leading-none font-bold text-ink">
                  {s.value}
                </dd>
                <dt className="mt-1 text-xs text-ink-2">{s.label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-ink-2">{voice.note}</p>
        )}
      </div>
    </li>
  );
}

/** The fade at both edges — a mask on the pixels, not a layer over the cards. */
const FADE = {
  maskImage:
    "linear-gradient(to bottom, transparent, var(--ink) 9%, var(--ink) 91%, transparent)",
  WebkitMaskImage:
    "linear-gradient(to bottom, transparent, var(--ink) 9%, var(--ink) 91%, transparent)",
} as const;

export async function Proof() {
  const t = await getTranslations("Landing.Sections");
  const VOICES = [
    {
      quote:
        t("quoteOne"),
      stats: [
        { value: "28", label: t("sessions", { count: 28 }) },
        { value: "216", label: t("studyMinutes", { count: 216 }) },
        { value: "5.0", label: t("studentRating") },
      ],
      fill: "bg-tint-amber",
    },
    {
      quote: t("quoteTwo"),
      stats: [
        { value: "82", label: t("minutes", { count: 82 }) },
        { value: "21", label: t("sessionAverage", { count: 21 }) },
      ],
      fill: "bg-tint-aubergine",
    },
    {
      quote: t("quoteThree"),
      /* No behavior data: it comes from an anonymous survey, so its source is its evidence */
      note: t("surveySource"),
      fill: "bg-tint-walnut",
    },
  ];
  return (
    <Section className="py-16 md:py-20">
      <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-12 xl:gap-16">
        {/* ————— The claim ————— */}
        <div>
          <h2 className="font-display font-bold text-ink">
            <span className="block text-7xl leading-none text-warmth md:text-8xl xl:text-9xl">
              92%
            </span>
            <span className="mt-5 block max-w-measure text-2xl leading-snug md:text-3xl xl:text-4xl">
              {t("proofTitle")}{" "}
              <span aria-hidden="true" className="text-[0.8em]">🫡</span>
            </span>
          </h2>

          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Stars value={RATING} />
            <p className="text-ink-2">
              {t.rich("rating", { rating: String(RATING), strong: (chunks) => <span className="font-semibold text-ink">{chunks}</span> })}
            </p>
          </div>

          <p className="mt-6 max-w-measure text-sm text-ink-2">
            {t("proofNote")}</p>
        </div>

        {/* ————— The testimonials flow ————— */}
        <div
          className="relative h-[26rem] overflow-hidden md:h-[32rem]"
          style={FADE}
        >
          <div className="animate-marquee marquee-track hover:[animation-play-state:paused]">
            <ul className="flex flex-col">
              {VOICES.map((v) => (
                <VoiceCard key={v.quote} voice={v} />
              ))}
            </ul>

            {/* The second copy completes the cycle and is not read */}
            <ul aria-hidden="true" className="flex flex-col">
              {VOICES.map((v) => (
                <VoiceCard key={v.quote} voice={v} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ————— Subscribe now —————

   **The heading is a verb, not a label**: «الأسعار» ("Prices") is an index
   heading, and «اشترك الآن» ("Subscribe now") is a request. Under it sits
   the comparison that justifies it.

   ⚠️ **«بسعر حصة واحدة» ("for the price of one session") is an anchor that
   the research file warns against** (finding 8: «مرساة سعر المدرس الخاص
   عندك مشكوك فيها», "your private-tutor price anchor is questionable").
   It was written on explicit request, and the per-session price must be
   pinned down before publishing, otherwise the sentence becomes an
   unsupported claim. Recorded in docs/STATE.md (section 9).

   **The sentence «بيكان نفسه في كل الخطط» ("Becan itself in every plan")
   was removed from here** on explicit request: the heading is a request,
   not a comparison, and explaining the equality at the point of request
   cools the impulse. It remains in the page where the student actually
   compares.

   **The featured one is the middle** (Lite), not the last: the middle is
   what the eye lands on first in a three-card grid, and the jump from the
   free plan to it is shorter — so it is more likely to be bought than the
   most expensive one.

   The plan card is shared with `/plans` (`components/becan/plan-card`) so the
   pricing look does not diverge between two places. The paid plan leads
   straight to payment, and the full comparison sits behind the «قارن
   الباقات» ("Compare plans") link under the grid. The free plan leads the
   visitor to `/join` and the student to their courses, as in `/plans`.

   **The section is static (no cookie reads here)**: the free plan's button
   is rendered in the visitor version, and a client component
   (`ViewerSwap`) swaps it for the student version after mounting. That is
   all a student changes on the landing page; there is no «الحالية»
   ("Current") badge here, so there is no need for their plan. Reading
   `getViewer()` here would make the whole page dynamic.

   **No chapter count in the card**, while minutes and their translation
   into hours remain — the brief requires the translation. The plans come
   from the server (`getPlans`): if reading them fails, the whole section
   disappears and the rest of the page is unaffected. */

export async function Pricing() {
  const [t, result] = await Promise.all([
    getTranslations("Landing.Sections"),
    getPlans(),
  ]);
  if (!result.ok) return null;
  return (
    <Section id="pricing" className="py-16 md:py-20">
      <SectionTitle>{t("pricingTitle")}</SectionTitle>

      <p className="mt-4 max-w-measure text-lg leading-base text-ink-2">
        {t.rich("pricingBody", { strong: (chunks) => <span className="font-semibold text-ink">{chunks}</span> })}
      </p>

      {/* `pt` leaves room for the featured card's raised height so it is not clipped */}
      <ul className="mt-10 grid items-stretch gap-4 md:grid-cols-3 md:pt-3">
        {result.plans.map((plan) => (
          <li key={plan.id}>
            <PlanCard
              plan={plan}
              showBadge={plan.featured}
              viewer="client"
            />
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <QuietLink href="/plans">{t("comparePlans")}</QuietLink>
      </div>

      <p className="mt-4 text-sm text-ink-2">
        {t.rich("pricingNote", { refunds: (chunks) => <Link href="/refunds" className="font-semibold text-pressable underline underline-offset-4">{chunks}</Link> })}
      </p>
    </Section>
  );
}

/* ————— Frequently asked questions on the landing page —————

   Five questions from `src/lib/data/faq.ts` itself — **no second copy of
   the text**: they are picked by their question, so if it changes in the
   source the error shows up in the build, not in the page.

   **The first is «وش الفرق بينك وبين ChatGPT؟»** ("What is the difference
   between you and ChatGPT?"), as the brief requires. With this, the first
   objection to the product returns to the landing page after having been
   removed from it — but as an
   answer in its place, not a standalone section that argues.

   Its position is **right before the capture strip**: the objection is
   cleared out of the way at the moment before the request, not after it. */

const LANDING_FAQ = [FAQ[0].questions[0], FAQ[1].questions[0], FAQ[0].questions[1], FAQ[3].questions[1], FAQ[3].questions[0]];

export async function LandingFaq() {
  const t = await getTranslations("Landing.Sections");
  return (
    <Section className="pb-16 md:pb-20">
      <SectionTitle>{t("faqTitle")}</SectionTitle>

      <div className="mt-8 max-w-measure overflow-hidden rounded-xl border border-line bg-surface">
        {LANDING_FAQ.map((item) => (
          <FaqItem key={item.q.ar} item={item} />
        ))}
      </div>

      <div className="mt-6">
        <QuietLink href="/faq">{t("faqLink")}</QuietLink>
      </div>
    </Section>
  );
}
