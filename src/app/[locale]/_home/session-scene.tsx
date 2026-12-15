import Image from "next/image";
import { getTranslations, getLocale } from "next-intl/server";
import { localize } from "@/i18n/localized";
import {
  BOARD,
  SLIDE_OF_TOPIC,
  TOPICS_META,
} from "@/lib/data/session-demo";

/* A glimpse of the real session screen — the brief forbids student photos
   from stock-image banks and asks for a scene from the product itself.

   It is the **whole** session, not just the board: topics rail · board ·
   slides — in the screen's own order and with its own surfaces, so the
   visitor sees what they will step into, not a part of it.

   The content is imported from the session text, not copied, so it cannot
   drift from what the student actually sees (pattern 4: real data instead
   of claims).

   Fully server-rendered: the staggered reveal is CSS, not Motion — a fixed
   motion. Had it been drawn with Motion, the lines would leave the server
   with opacity:0 and half of the Hero would stay invisible until
   JavaScript runs. */

const HEAD = BOARD.find((b) => b.kind === "head");
const ITEMS = BOARD.filter((b) => b.kind === "item").slice(0, 2);
const PENALTY = BOARD.find((b) => b.kind === "penalty");

/** The first slide the chapter goes through — from the topic map itself.
    The image `public/slides/hero-slide-<N>.webp` is generated from this
    page; if the number changes, regenerate it: `scripts/render-hero-slide.py`. */
const SLIDE = SLIDE_OF_TOPIC[0];
const TOPICS = TOPICS_META.length;

/** The order in which the lines appear — a line never comes before it is
    spoken (pattern 2). The delay here is an offset inside a repeating
    cycle, not the start of a one-time run. */
const STEP_MS = 750;
const at = (i: number) => ({ animationDelay: `${350 + i * STEP_MS}ms` });

export async function SessionScene() {
  const t = await getTranslations("Landing.Demo");
  const locale = await getLocale();
  return (
    <figure
      data-theme="dark"
      data-surface="session"
      /* Text under [data-surface] inherits the body color, not the surface color — pinned here */
      className="overflow-hidden rounded-xl border border-line bg-ground text-ink shadow-lift"
    >
      <figcaption className="sr-only">
        {t("caption")}</figcaption>

      {/* Session header */}
      <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
        <p className="flex shrink-0 items-center gap-2 text-xs font-semibold text-live">
          <span className="relative flex h-2 w-2 items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute h-full w-full rounded-pill bg-live animate-speak"
            />
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-pill bg-live"
            />
          </span>
          {t("explaining")}</p>
        <p className="min-w-0 truncate text-xs text-ink-2">
          {t("course")}</p>
      </div>

      {/* The three columns in the session's order: topics · board · slides */}
      <div className="flex gap-2 p-2">
        <TopicsRail />

        <div className="chalkboard min-w-0 flex-[2] space-y-3 rounded-lg border border-chalkboard-edge px-4 py-4">
          {HEAD ? (
            <p
              dir="auto"
              style={at(0)}
              className="animate-board-loop text-sm leading-base font-bold text-ink"
            >
              {localize(HEAD.text, locale)}
            </p>
          ) : null}

          {ITEMS.map((item, i) => (
            <p
              key={item.n}
              dir="auto"
              style={at(i + 1)}
              className="animate-board-loop flex items-baseline gap-2 text-xs"
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-aubergine-mid text-[10px] font-bold text-on-dominant">
                {item.n}
              </span>
              <span className="min-w-0">
                {/* The text color is built conditionally, not stacked: two
                    text-color classes have equal priority, and the winner
                    would be Tailwind's ordering */}
                <span
                  className={
                    item.mark
                      ? "rounded-sm bg-tint-amber px-1 font-semibold text-ground"
                      : "font-semibold text-ink"
                  }
                >
                  {localize(item.term, locale)}
                </span>
                <span className="text-ink-2"> — {localize(item.gloss, locale)}</span>
              </span>
            </p>
          ))}

          {PENALTY ? (
            <p
              dir="auto"
              style={at(ITEMS.length + 1)}
              className="animate-board-loop rounded-md border-s-4 border-s-pressable bg-surface-2 px-3 py-2 text-xs text-ink"
            >
              <span className="font-semibold text-pressable">
                {t("penalty")}{" "}
              </span>
              {localize(PENALTY.text, locale)}
            </p>
          ) : null}
        </div>

        <SlidesColumn />
      </div>
    </figure>
  );
}

/** The narrow topics column — connected numbered circles, as in the session. */
function TopicsRail() {
  return (
    <div className="hidden w-9 shrink-0 flex-col items-center rounded-lg border border-line bg-panel py-2 sm:flex">
      <p className="text-[9px] font-semibold text-ink-2">1/{TOPICS}</p>
      <ol className="mt-1.5 flex flex-col items-center">
        {Array.from({ length: 5 }).map((_, i) => (
          <li key={i} className="flex flex-col items-center">
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-pill border text-[9px] font-bold ${i === 0
                ? "border-transparent bg-ink text-ground"
                : "border-ink-3 text-ink-2"
                }`}
            >
              {i + 1}
            </span>
            {i < 4 ? (
              <span aria-hidden="true" className="h-2 w-px bg-line" />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The slides column — the open slide is framed in walnut, as in the session.
    A static image at the real page ratio 4:3 (720×540) with no cropping —
    the embedded PDF viewer does not work for a box this small. The file is
    already compressed at three times the displayed width, so it is served
    as is (`unoptimized`) with no re-encoding. */
async function SlidesColumn() {
  const t = await getTranslations("Landing.Demo");
  return (
    <div className="hidden w-24 shrink-0 flex-col gap-2 md:flex">
      <Image
        src={`/slides/hero-slide-${SLIDE}.webp`}
        alt={t("slideTitle")}
        width={288}
        height={216}
        unoptimized
        className="block aspect-[4/3] w-full rounded-md border-2 border-warmth bg-panel"
      />

      {/* Two folded slides after it — they say the stack is longer */}
      {[1, 2].map((n) => (
        <span
          key={n}
          aria-hidden="true"
          className="block aspect-[4/3] w-full rounded-md border border-line bg-panel"
        />
      ))}
    </div>
  );
}
