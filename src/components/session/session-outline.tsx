"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Dialog, RadioGroup } from "radix-ui";
import type { Lang, Pace, SessionSnapshot } from "@becan/player";
import { CheckIcon, Chevron, CloseIcon } from "@/components/becan/icons";
import type { LessonTopicsState, OutlineSource } from "./use-lesson-topics";

/* فهرس الفصل: دروسه ومواضيعه، والقفز إلى أي بداية (الدرس يبدأ بمقدّمته، والموضوع بلا مقدّمة)، ومعه وتيرة الشرح.

   ثلاثة أشكال لمحتوى واحد (`OutlineContent`):
   - **العمود** (`OutlineRail`، من 768px): مطويًّا بشكل عمود الدروس القديم على حافة البداية (زرّ الفتح، «دروس»، موضع الدرس،
     ودوائر الدروس المرقّمة تقفز إلى بداية الدرس)؛ ومفتوحًا يصير لوح الفهرس نفسه بعرضه في مكان العمود. من 1024px يأخذ مكانه في
     الصفّ فيضيق المسرح والسلايدات؛ وعلى التابلت يطفو فوق المسرح من حافة البداية كي يبقى للمسرح والسلايدات عرضهما. لوحٌ في الصفحة
     لا نافذة: لا حبس تركيز، وEscape أو زرّ الطيّ يطويه ويعيد التركيز إلى من فتحه.
   - **المسار** (`OutlineTrack`، الجوال): دوائر الدروس أفقيًا تحت الشريط العلوي، وزرّه يفتح الورقة.
   - **الورقة** (`OutlineSheet`، الجوال): نافذة Radix من الأسفل (الثلث السفلي، النمط ١٠) بحبس التركيز وEscape.

   عناوين الدروس والمواضيع محتوى بلغة الشرح (`lang`) وما سواها بلغة الواجهة؛ الاتجاه يرثه كل شيء من الصفحة (خصائص منطقية
   وحدها)، والشيفرون يدور بحسب اتجاه الواجهة فيشير دائمًا إلى حيث يُفتح اللوح أو يُطوى. */

export type OutlineActions = {
  jump: (to: { lesson: string; topic?: string }) => void;
  setPace: (pace: Pace) => void;
  restartTopic: () => void;
};

/** كم ننتظر استقرار الاختيار قبل أن تأخذ الجلسة الوتيرة: Radix يختار الراديو عند التركيز بالسهم، فالتنقّل بين
    ثلاثة خيارات لا يكتب `PUT /me/pace` عند كل محطة بل مرة واحدة عند القرار. */
export const PACE_SETTLE_MS = 400;

const PACES = ["detailed", "standard", "revision"] as const satisfies readonly Pace[];

const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2";
const ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-1.5 text-start leading-base text-ink hover:bg-surface-2 aria-[current=true]:bg-surface aria-[current=true]:font-semibold";
/** زرّ أيقونة شبحيّ بقياس 44px للّمس و32px حين المؤشّر فأرة (كعمود الدروس القديم) */
const GHOST =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-surface hover:text-ink";

/** هل عرض الموضوع الجاري بوتيرة غير وتيرة الجلسة؟ حينها يُعرض «أعد هذا الموضوع بالوتيرة الجديدة». */
export function canRestartAtNewPace(snapshot: SessionSnapshot): boolean {
  return snapshot.topic !== null && snapshot.topicPace !== null && snapshot.topicPace !== snapshot.pace;
}

type LessonState = "none" | "now" | "done";

/** حال كل درس في الدوائر: الجاري «الآن»؛ وكلها «أنهيته» حين أنهى الطالب الفصل (النواة لا تعرف ما أنهاه درسًا درسًا). */
function lessonStates(snapshot: SessionSnapshot, outline: OutlineSource): LessonState[] {
  const finished = snapshot.resume?.finished === true || snapshot.phase === "chapter-end";
  return outline.chapter.lessons.map((lesson) =>
    lesson.slug === snapshot.lesson && snapshot.phase !== "chapter-end" ? "now" : finished ? "done" : "none",
  );
}

type OutlineProps = {
  snapshot: SessionSnapshot;
  /** لغة الشرح: عناوين الدروس والمواضيع محتوى بلغتها */
  lang: Lang;
  outline: OutlineSource;
  actions: OutlineActions;
};

/* ————— المحتوى المشترك: الوتيرة ثم الدروس ومواضيعها ————— */

type Topics = LessonTopicsState;

function OutlineContent({ snapshot, lang, outline, actions, topics, onDone }: OutlineProps & {
  /** مواضيع الدروس: تُحفظ في الغلاف (العمود أو الورقة) فلا تُجلب ثانية كلما فُتح */
  topics: Topics;
  /** بعد قفزة أو إعادة موضوع: الورقة تُغلق، والعمود الطافي يُطوى */
  onDone: () => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const paceLabelId = useId();
  const locale = useLocale();
  const [chosenPace, setChosenPace] = useState<Pace | null>(null);
  const pendingPace = useRef<Pace | null>(null);
  const paceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const currentPace = useRef(snapshot.pace);
  const commitTo = useRef(actions.setPace);
  useEffect(() => {
    currentPace.current = snapshot.pace;
    commitTo.current = actions.setPace;
  });
  /* الاختيار المستقر وحده يغيّر وتيرة الجلسة؛ وما لم يتغيّر عمّا في الجلسة لا يُرسَل */
  const settlePace = useCallback(() => {
    clearTimeout(paceTimer.current);
    const pace = pendingPace.current;
    pendingPace.current = null;
    if (pace !== null && pace !== currentPace.current) commitTo.current(pace);
  }, []);
  const choosePace = (pace: Pace) => {
    pendingPace.current = pace;
    setChosenPace(pace);
    clearTimeout(paceTimer.current);
    paceTimer.current = setTimeout(() => {
      settlePace();
      setChosenPace(null);
    }, PACE_SETTLE_MS);
  };
  /* إغلاق اللوح أو طيّه قرار: ما اختاره الطالب ولم يستقر بعد يُعتمد لحظة زواله */
  useEffect(() => settlePace, [settlePace]);
  const { topicsOf, retry } = topics;
  const loadingTopics = outline.chapter.lessons.some((lesson) => topicsOf(lesson.slug) === undefined);
  const contentDir = lang === "ar" ? "rtl" : "ltr";
  const jump = (to: { lesson: string; topic?: string }) => {
    settlePace();
    actions.jump(to);
    onDone();
  };

  return (
    <>
      {/* منطقة حيّة دائمة: يُعلَن «يجهّز المواضيع…» لقارئ الشاشة مرة واحدة، والنصّ المرئي تحت كل درس مخفي عنه */}
      <p aria-live="polite" className="sr-only">{loadingTopics ? t("topicsLoading") : ""}</p>

      <section aria-labelledby={paceLabelId} className="flex flex-col gap-3">
        <h3 id={paceLabelId} className="ps-3 text-sm font-semibold text-ink-2">{t("pace")}</h3>
        <RadioGroup.Root
          value={chosenPace ?? snapshot.pace}
          onValueChange={(value) => choosePace(value as Pace)}
          aria-labelledby={paceLabelId}
          dir={locale === "ar" ? "rtl" : "ltr"}
          className="flex items-center gap-0.5 self-start rounded-pill bg-surface p-0.5"
        >
          {PACES.map((pace) => (
            <RadioGroup.Item
              key={pace}
              value={pace}
              className="inline-flex h-11 items-center rounded-pill px-4 text-sm font-semibold text-ink-2 transition-colors hover:text-ink aria-checked:bg-ink aria-checked:text-ground"
            >
              {t(`paceOptions.${pace}`)}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        <p className="ps-3 text-sm leading-base text-ink-2">{t("paceHint")}</p>
        {canRestartAtNewPace(snapshot) ? (
          <button
            type="button"
            onClick={() => {
              settlePace();
              actions.restartTopic();
              onDone();
            }}
            className={`${SECONDARY} self-start`}
          >
            {t("restartTopic")}
          </button>
        ) : null}
      </section>

      <nav aria-label={t("outlineList")}>
        <ol className="flex flex-col gap-3">
          {outline.chapter.lessons.map((lesson, lessonIndex) => {
            const here = snapshot.lesson === lesson.slug;
            const entry = topicsOf(lesson.slug);
            const title = lesson.title[lang];
            return (
              <li key={lesson.slug} className="flex flex-col gap-1">
                <button
                  type="button"
                  aria-current={here && snapshot.topic === null ? "true" : undefined}
                  aria-label={t("jumpLesson", { lesson: title })}
                  onClick={() => jump({ lesson: lesson.slug })}
                  className={`${ROW} font-bold`}
                >
                  {/* الرقم في عمود بعرض ثابت فتصطفّ العناوين بعده، وهو العمود نفسه في الاتجاهين */}
                  <span aria-hidden="true" className="w-5 shrink-0 text-center text-ink-2">{number(lessonIndex + 1)}</span>
                  <span lang={lang} dir={contentDir} className="min-w-0 flex-1 text-start">{title}</span>
                </button>

                {entry === undefined ? (
                  <p aria-hidden="true" className="ms-8 px-3 text-sm text-ink-2">{t("topicsLoading")}</p>
                ) : entry.status === "error" ? (
                  <div className="ms-8 flex flex-wrap items-center gap-2 px-3 text-sm text-ink-2">
                    <p role="alert">{t("topicsFailed")}</p>
                    <button type="button" onClick={() => retry(lesson)} className="min-h-11 px-2 font-semibold text-ink underline">
                      {t("retry")}
                    </button>
                  </div>
                ) : (
                  /* المواضيع تحت عنوان الدرس: خطّها على حافة البداية تحت رقم الدرس */
                  <ol aria-label={title} className="ms-5 flex flex-col border-s border-line ps-2">
                    {entry.topics.map((topic, topicIndex) => (
                      <li key={topic.slug}>
                        <button
                          type="button"
                          aria-current={here && snapshot.topic === topic.slug ? "true" : undefined}
                          onClick={() => jump({ lesson: lesson.slug, topic: topic.slug })}
                          className={ROW}
                        >
                          <span aria-hidden="true" className="w-5 shrink-0 text-center text-sm text-ink-2">{number(topicIndex + 1)}</span>
                          <span lang={lang} dir={contentDir} className="min-w-0 flex-1 text-start">{topic.title[lang]}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}

/* ————— دائرة الدرس المرقّمة: حاله لونًا وعلامة، ورقمه نصًّا ————— */

function LessonPip({ n, state, active }: { n: string; state: LessonState; active: boolean }) {
  const skin =
    state === "done"
      ? "border-transparent bg-success text-ground"
      : state === "now"
        ? "border-transparent bg-ink text-ground"
        : "border-ink-3 text-ink-2";
  return (
    <span className="relative flex h-5 w-5 shrink-0 items-center justify-center">
      {state === "now" ? <span aria-hidden="true" className="absolute h-5 w-5 rounded-pill bg-success motion-safe:animate-speak" /> : null}
      <span
        className={`relative flex h-5 w-5 items-center justify-center rounded-pill border text-[10px] font-bold transition-colors ${skin} ${
          active ? "ring-1 ring-ink ring-offset-1 ring-offset-panel" : ""
        }`}
      >
        {/* المنتهي بعلامة لا بلون وحده */}
        {state === "done" ? <CheckIcon className="h-3 w-3" /> : n}
      </span>
    </span>
  );
}

function usePips(snapshot: SessionSnapshot, lang: Lang, outline: OutlineSource) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const states = lessonStates(snapshot, outline);
  return outline.chapter.lessons.map((lesson, i) => ({
    slug: lesson.slug,
    n: number(i + 1),
    state: states[i]!,
    current: lesson.slug === snapshot.lesson,
    label: t("lessonAccessible", { number: number(i + 1), lesson: lesson.title[lang], state: t(`lessonState.${states[i]!}`) }),
    title: t("lessonTitle", { number: number(i + 1), lesson: lesson.title[lang] }),
  }));
}

/* ————— العمود (من 768px) ————— */

/** شيفرون الطيّ والفتح: اللوح يُفتح نحو نهاية السطر ويُطوى نحو بدايته، فالدوران يتبع اتجاه الواجهة */
function FoldChevron({ toward }: { toward: "end" | "start" }) {
  return (
    <Chevron
      className={`h-4 w-4 transition-transform motion-reduce:transition-none ${
        toward === "end" ? "ltr:-rotate-90 rtl:rotate-90" : "ltr:rotate-90 rtl:-rotate-90"
      }`}
    />
  );
}

export function OutlineRail({
  expanded,
  onExpand,
  onFold,
  returnFocus,
  ...props
}: OutlineProps & {
  expanded: boolean;
  /** زرّ الفتح في العمود: `opener` يستعيد التركيز عند الطيّ */
  onExpand: (opener: HTMLElement) => void;
  onFold: () => void;
  /** مواضيع الدروس: تُجلب في الشاشة مرة واحدة ويشاركها العمود والورقة والسلايدات (`useLessonTopics`) */
  topics: Topics;
  /** من فتح اللوح (زرّ الشريط مثلًا) يستعيد التركيز بعد الطيّ؛ وإلا زرّ الفتح في العمود */
  returnFocus?: () => HTMLElement | null;
}) {
  const { snapshot, lang, outline, actions, topics } = props;
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const pips = usePips(snapshot, lang, outline);
  const current = pips.findIndex((pip) => pip.current);
  const toggle = useRef<HTMLButtonElement>(null);
  const fold = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  /* فتح اللوح ينقل التركيز إلى زرّ طيّه (أول ما فيه)؛ والطيّ من داخله (أو تركيزٌ سقط مع اللوح الزائل) يعيده إلى من فتحه،
     وإلا إلى زرّ العمود. طيٌّ من زرّ الفهرس في الشريط يترك التركيز عليه. */
  const was = useRef(expanded);
  const foldedFromInside = useRef(false);
  const returnTo = useRef(returnFocus);
  useEffect(() => {
    returnTo.current = returnFocus;
  });
  useLayoutEffect(() => {
    if (was.current === expanded) return;
    was.current = expanded;
    if (expanded) {
      fold.current?.focus();
      return;
    }
    const lost = !document.activeElement || document.activeElement === document.body;
    if (!foldedFromInside.current && !lost) return;
    foldedFromInside.current = false;
    const opener = returnTo.current?.();
    (opener?.isConnected ? opener : toggle.current)?.focus();
  }, [expanded]);
  const doFold = () => {
    foldedFromInside.current = true;
    onFold();
  };
  /* القفز من اللوح الطافي (دون 1024px) يطويه فيعود المسرح ظاهرًا؛ اللوح المثبَّت يبقى مفتوحًا والطالب يرى أين صار */
  const afterJump = () => {
    if (!window.matchMedia("(min-width: 64rem)").matches) doFold();
  };

  return (
    <div className="relative hidden shrink-0 md:flex">
      {expanded ? (
        <>
          {/* مكان العمود محفوظ على التابلت فلا يتحرّك المسرح حين يطفو اللوح فوقه */}
          <div aria-hidden="true" className="w-16 lg:hidden" />
          <section
            aria-labelledby={titleId}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.defaultPrevented) {
                event.preventDefault();
                doFold();
              }
            }}
            className="absolute inset-y-0 start-0 z-30 flex w-80 flex-col gap-5 overflow-y-auto rounded-xl border border-line bg-panel p-3 shadow-lift animate-board-in lg:static lg:shadow-none"
          >
            <div className="flex items-center gap-2">
              <button
                ref={fold}
                type="button"
                onClick={doFold}
                aria-expanded="true"
                aria-label={t("closeOutline")}
                title={t("closeOutline")}
                className={`${GHOST} pointer-fine:h-8 pointer-fine:w-8`}
              >
                <FoldChevron toward="start" />
              </button>
              <h2 id={titleId} className="min-w-0 flex-1 text-lg font-bold text-ink">{t("outlineTitle")}</h2>
            </div>
            <OutlineContent snapshot={snapshot} lang={lang} outline={outline} actions={actions} topics={topics} onDone={afterJump} />
          </section>
        </>
      ) : (
        <nav
          aria-label={t("outlineList")}
          className="flex min-h-0 w-16 flex-1 flex-col items-center overflow-hidden rounded-xl border border-line bg-panel py-2"
        >
          <button
            ref={toggle}
            type="button"
            onClick={(event) => onExpand(event.currentTarget)}
            aria-expanded="false"
            aria-label={t("openOutline")}
            title={t("openOutline")}
            className={`${GHOST} pointer-fine:h-8 pointer-fine:w-8`}
          >
            <FoldChevron toward="end" />
          </button>
          <p className="mt-1 shrink-0 text-[10px] font-semibold text-ink-2">{t("lessonsShort")}</p>
          {current >= 0 ? (
            <p className="shrink-0 text-[10px] text-ink-2">
              {t("lessonPosition", { number: number(current + 1), total: number(pips.length) })}
            </p>
          ) : null}
          <ol className="no-scrollbar mt-2 flex min-h-0 flex-1 flex-col items-center overflow-y-auto">
            {pips.map((pip, i) => (
              <li key={pip.slug} className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => actions.jump({ lesson: pip.slug })}
                  aria-current={pip.current ? "step" : undefined}
                  aria-label={pip.label}
                  title={pip.title}
                  className="flex h-11 w-11 items-center justify-center rounded-pill pointer-fine:h-7 pointer-fine:w-7"
                >
                  <LessonPip n={pip.n} state={pip.state} active={pip.current} />
                </button>
                {i < pips.length - 1 ? (
                  <span aria-hidden="true" className={`h-2.5 w-px shrink-0 ${pip.state === "done" ? "bg-success" : "bg-line"}`} />
                ) : null}
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  );
}

/* ————— المسار والورقة (الجوال) ————— */

export function OutlineTrack({
  open,
  onOpen,
  ...props
}: Omit<OutlineProps, "actions"> & { actions: Pick<OutlineActions, "jump">; open: boolean; onOpen: (opener: HTMLElement) => void }) {
  const { snapshot, lang, outline, actions } = props;
  const t = useTranslations("Session");
  const pips = usePips(snapshot, lang, outline);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const element = list.current?.querySelector('[aria-current="step"]');
    element?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [snapshot.lesson]);

  return (
    <div className="flex shrink-0 items-center gap-1 px-2 md:hidden">
      {/* زرّ الفتح في بداية السطر، خارج الجزء المُمرَّر فيبقى مكانه */}
      <button
        type="button"
        onClick={(event) => onOpen(event.currentTarget)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("openOutline")}
        title={t("openOutline")}
        className={GHOST}
      >
        <Chevron className="h-4 w-4" />
      </button>
      <ol ref={list} aria-label={t("outlineList")} className="no-scrollbar flex min-w-0 flex-1 items-center overflow-x-auto">
        {pips.map((pip, i) => (
          <li key={pip.slug} className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => actions.jump({ lesson: pip.slug })}
              aria-current={pip.current ? "step" : undefined}
              aria-label={pip.label}
              title={pip.title}
              className="flex h-11 w-11 items-center justify-center rounded-pill"
            >
              <LessonPip n={pip.n} state={pip.state} active={pip.current} />
            </button>
            {i < pips.length - 1 ? (
              <span aria-hidden="true" className={`h-px w-3 shrink-0 ${pip.state === "done" ? "bg-success" : "bg-line"}`} />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function OutlineSheet({
  open,
  onOpenChange,
  onCloseAutoFocus,
  ...props
}: OutlineProps & {
  /** مواضيع الدروس المشتركة، كما في العمود */
  topics: Topics;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay data-theme="dark" data-surface="session" className="bcn-menu-overlay fixed inset-0 z-40 bg-ground/80" />
        <Dialog.Content
          dir={locale === "ar" ? "rtl" : "ltr"}
          data-theme="dark"
          data-surface="session"
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className="bcn-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col gap-5 overflow-y-auto rounded-t-xl border-t border-line bg-panel p-4 text-ink shadow-lift"
        >
          <SheetHeader title={<Dialog.Title className="min-w-0 flex-1 ps-3 text-xl font-bold text-ink">{t("outlineTitle")}</Dialog.Title>} />
          <OutlineContent {...props} onDone={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SheetHeader({ title }: { title: ReactNode }) {
  const t = useTranslations("Session");
  return (
    <div className="flex items-center justify-between gap-2">
      {title}
      <Dialog.Close asChild>
        <button
          type="button"
          aria-label={t("closeOutline")}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill border border-line text-ink hover:bg-surface-2"
        >
          <CloseIcon />
        </button>
      </Dialog.Close>
    </div>
  );
}
