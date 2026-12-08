"use client";

import { useCallback, useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { ExpandIcon, ShrinkIcon } from "@/components/becan/icons";
import { ChatPanel } from "./chat-panel";
import { ControlsBar } from "./controls-bar";
import { SessionEnded } from "./session-ended";
import { Outline } from "./session-outline";
import type { BoardModel, LayoutProps } from "./session-screen";
import { SlidesPane } from "./slides-pane";
import { Caption, StageFrame, StageHeading } from "./stage-frame";
import { TopBar } from "./top-bar";

/* شاشة الحصة الجارية: شجرة واحدة تضع كل جزء مرة واحدة، وشبكة CSS ترتّبها بحسب الترتيب (`compact:` و`wide:` و`board:`، ومعها
   `landscape:`/`portrait:` للسبورة بملء الشاشة). الأجزاء في المكان نفسه من الشجرة في كل ترتيب، فلا يُعاد تركيب إطار المسرح ولا
   عارض السلايدات حين يتبدّل الترتيب (قلب الجهاز، تكبير النافذة، ملء الشاشة).

   - `compact`: الشريط العلوي للتوجّه (الخروج، وموضع الطالب وعنوان الموضوع، والباقي من الحصة)، والسبورة بعرض العمود بنسبة المحرّك
     وزرّ ملء الشاشة في زاويتها، والنصّ المنطوق تحتها بمكان محجوز، ثم بطاقة السلايدات بشريطها، والشريط السفلي. المحادثة ورقة تقف
     تحت السبورة مباشرة فتغطّي ما تحتها وتبقى الإجابة الحيّة المرسومة ظاهرة، والفهرس ورقة من الأسفل. على التابلت الرأسي العمود
     نفسه في وسط الشاشة لا يتجاوز 44rem، والسبورة لا تأخذ من الارتفاع ما يحتاجه ما تحتها.
   - `wide`: الشريط العلوي بمعلوماته، وعمود الفهرس الثابت (72px) ولوحه الطافي، وعمود المسرح (العنوان فوقه، والنصّ المنطوق والسطح
     تحته) بعرض المسرح نفسه، وعمود السلايدات أو المحادثة؛ بلا عمود جانبي يتوسّط المسرح ما بقي.
   - `board` السبورة بملء الشاشة: أفقيًا عمود البداية (الخروج لمن دخلها بالزرّ، وعنوان الموضوع، والنصّ المنطوق) والسبورة بكل
     الارتفاع وعمود الأزرار؛ والمحادثة تأخذ مكان العمودين. رأسيًا (لم يُقلب الجهاز ولم يقبل المتصفح قفل الاتجاه) السبورة بعرض
     الشاشة في وسطها والأزرار تحتها. */

/* عمود المسرح على `wide`: أكبر ما يتّسع له الارتفاع بنسبة المحرّك (ناقص العنوان والنصّ المنطوق والسطح وفجواتها، نحو 15rem)، ولا
   يزيد على ما يبقى بعد عمود الفهرس (4.5rem) والفجوات وأدنى عرض للعمود الجانبي (20rem). وحده فيتوسّط ما بقي: الفجوات ثلاث
   (8.25rem مع العمود). الإطار داخله يُحتوى مرة ثانية بمقاس خانته فلا يُقصّ لو زاد ما فوقه أو تحته */
const STAGE_COL = (aside: boolean) =>
  `min(calc(100cqw - ${aside ? "27rem" : "8.25rem"}), calc((100cqh - 15rem) * var(--stage-aspect, 1.3333)))`;
/* السبورة بملء الشاشة أفقيًا: كل الارتفاع بنسبة المحرّك، ويبقى للعمودين بجانبها 20rem على الأقل أو ربع العرض على الشاشات الكبيرة
   (فلا يلتفّ زرّ الخروج في عمود ضيّق)، و2rem زيادة لعمود المحادثة (وعمود السبورة معها أعرض بهامش بدايتها) */
const BOARD_W = (chat: boolean) =>
  `min(calc(100cqh * var(--stage-aspect, 1.3333)), calc(100cqw - max(${chat ? "22rem, 25cqw + 2rem" : "20rem, 25cqw"})))`;

/* الشبكة. الخانات بأسمائها: `rail` الفهرس، `head` العنوان، `stage` المسرح (ونصّه المنطوق على `wide`)، `caption` النصّ المنطوق،
   `controls` الشريط، `slides` و`aside` و`chat` الألواح. */
const GRID = {
  compact:
    "compact:mx-auto compact:max-w-[44rem] compact:grid-cols-[minmax(0,1fr)] compact:grid-rows-[auto_auto_minmax(0,1fr)_auto] compact:[grid-template-areas:'stage'_'caption'_'slides'_'controls']",
  wideAside:
    "wide:grid-cols-[4.5rem_var(--stage-col)_minmax(0,1fr)] wide:[grid-template-areas:'rail_head_aside'_'rail_stage_aside'_'rail_controls_aside']",
  wideSolo:
    "wide:grid-cols-[4.5rem_minmax(0,1fr)_var(--stage-col)_minmax(0,1fr)] wide:[grid-template-areas:'rail_._head_.'_'rail_._stage_.'_'rail_._controls_.']",
  wide: "wide:grid-rows-[auto_minmax(0,1fr)_auto] wide:gap-x-5 wide:gap-y-3",
  board:
    "board:landscape:grid-cols-[minmax(0,1fr)_var(--board-w)_minmax(0,1fr)] board:landscape:grid-rows-[auto_minmax(0,1fr)] board:landscape:[grid-template-areas:'head_stage_controls'_'caption_stage_controls'] board:portrait:grid-rows-[auto_minmax(0,1fr)_auto_auto_minmax(0,1fr)_auto] board:portrait:[grid-template-areas:'head'_'.'_'stage'_'caption'_'.'_'controls']",
  boardChat:
    "board:landscape:grid-cols-[calc(var(--board-w)+0.75rem)_minmax(0,1fr)] board:landscape:grid-rows-[minmax(0,1fr)] board:landscape:[grid-template-areas:'stage_chat'] board:portrait:grid-rows-[auto_auto_auto_minmax(0,1fr)] board:portrait:[grid-template-areas:'head'_'stage'_'caption'_'chat']",
} as const;

export function SessionLayout({ screen, view, chatPanel }: LayoutProps) {
  const t = useTranslations("Session");
  const { arrangement, snapshot, chat, slides, outline, controls, board } = screen;
  /* الزرّان اللذان يتبادلان التركيز (`useFullBoard`) */
  const enterButton = useRef<HTMLButtonElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const fullBoard = useFullBoard(board, enterButton, exitButton);
  const compact = arrangement === "compact";
  const wide = arrangement === "wide";
  const boardChat = arrangement === "board" && chat.shown;
  const aside = slides.shown || chat.shown;
  const heading = <StageHeading kicker={screen.heading.kicker} title={screen.heading.title} lang={screen.lang} />;
  /* حالة «اسأل» في مكان واحد: فوق المسرح على `wide`، وفي لوح المحادثة حين يغطّي الشريط، وإلا في الشريط */
  const statusInChat = !wide && chat.shown;
  /* على `compact` ورقة المحادثة تغطّي ما تحت السبورة: خارج التركيز وشجرة الوصول ما دامت مفتوحة */
  const covered = compact && chat.shown;

  return (
    <>
      {arrangement === "board" ? null : (
        <TopBar
          phase={screen.phase}
          courseName={screen.courseName}
          chapterNo={screen.chapterNo}
          supportHint={screen.supportHint}
          exit={screen.over ? "leave" : "end"}
          onExit={screen.requestExit}
          session={{
            heading: compact ? heading : null,
            secondsLeft: screen.secondsLeft,
            language: screen.lang,
            chatPhase: chat.shown ? screen.phase : null,
          }}
        />
      )}
      <main
        ref={view}
        className="min-h-0 flex-1 [container-type:size] wide:p-6 board:landscape:pb-[max(0.75rem,env(safe-area-inset-bottom))] board:landscape:pt-3 board:landscape:px-[max(env(safe-area-inset-left),env(safe-area-inset-right))] board:portrait:pb-[max(1rem,env(safe-area-inset-bottom))] board:portrait:pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <div
          className={`grid h-full ${GRID.compact} ${GRID.wide} ${aside ? GRID.wideAside : GRID.wideSolo} ${boardChat ? GRID.boardChat : GRID.board}`}
          style={{ "--stage-col": STAGE_COL(aside), "--board-w": BOARD_W(chat.shown) } as CSSProperties}
        >
          {snapshot && outline ? (
            <Outline
              model={outline}
              arrangement={wide ? "wide" : "sheet"}
              snapshot={snapshot}
              lang={screen.lang}
              courseName={screen.courseName}
              chapterNo={screen.chapterNo}
            />
          ) : null}

          {compact ? null : (
            /* `wide`: موضع الطالب وعنوان الموضوع فوق المسرح، وفي نهاية السطر حالة السؤال أو تلميح النقر على السبورة. `board`: الخروج
               من ملء الشاشة (لمن دخلها بالزرّ) والعنوان؛ والمحادثة تأخذ مكان العمود أفقيًا فيبقى العنوان (`h1` الشاشة) لقارئ الشاشة */
            <div
              className={`[grid-area:head] flex gap-2.5 wide:items-end wide:justify-between wide:gap-4 board:landscape:flex-col board:landscape:pe-3.5 board:landscape:ps-4 board:portrait:mb-3 board:portrait:items-center board:portrait:gap-3 board:portrait:px-3 ${
                boardChat ? "board:landscape:sr-only" : ""
              }`}
            >
              {board.expanded && arrangement === "board" ? (
                <button
                  ref={exitButton}
                  type="button"
                  onClick={fullBoard.exit}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 self-start rounded-pill border border-line pe-3 ps-2 text-[0.8125rem] font-medium text-ink transition-colors hover:bg-panel"
                >
                  <ShrinkIcon className="h-[18px] w-[18px]" />
                  {t("exitFullBoard")}
                </button>
              ) : null}
              {heading}
              {wide ? (
                <div className="group/hint flex max-w-[45%] flex-col items-end gap-1 text-end text-[0.8125rem] leading-snug text-ink-2">
                  {screen.askStatus}
                  {screen.stageHint ? <p className="group-has-[[role=status]:not(:empty)]/hint:hidden">{t("stageHint")}</p> : null}
                </div>
              ) : null}
            </div>
          )}

          {/* المسرح ونصّه المنطوق. على `wide` خانة واحدة: الإطار أكبر ما تتّسع له بعد النصّ تحته (يُحتوى بمقاسها فلا يُقصّ لو زاد ما
              فوقه أو تحته) والنصّ ملتصق به. في غيره يذوب الغلاف (`contents`) فلكلٍّ خانته: على `compact` الإطار بعرض العمود ولا يأخذ
              من الارتفاع ما يحتاجه ما تحته، والمحادثة تغطّي النصّ؛ وبملء الشاشة أفقيًا الإطار بعرض عموده (من الارتفاع) في وسطه والنصّ في
              عمود البداية */}
          <div className="contents wide:flex wide:min-h-0 wide:min-w-0 wide:flex-col wide:gap-3 wide:[container-type:size] wide:[grid-area:stage]">
            <StageFrame
              stage={screen.stage}
              className={`shrink-0 [aspect-ratio:var(--stage-ratio,4/3)] compact:w-[min(calc(100%-1rem),calc((100cqh-16rem)*var(--stage-aspect,1.3333)))] compact:justify-self-center compact:[grid-area:stage] wide:mx-auto wide:w-[min(100cqw,calc((100cqh-4.25rem)*var(--stage-aspect,1.3333)))] board:[grid-area:stage] board:landscape:self-center board:portrait:w-[calc(100%-1rem)] board:portrait:justify-self-center ${
                boardChat ? "board:landscape:ms-3 board:landscape:w-[calc(100%-0.75rem)]" : "board:landscape:w-full"
              }`}
            >
              {arrangement === "board" ? null : (
                <button
                  ref={enterButton}
                  type="button"
                  onClick={fullBoard.enter}
                  aria-label={t("fullBoard")}
                  title={t("fullBoard")}
                  className="absolute bottom-1 end-1 flex h-11 w-11 items-center justify-center"
                >
                  <span className="flex h-[2.125rem] w-[2.125rem] items-center justify-center rounded-pill border border-line bg-panel text-ink">
                    <ExpandIcon className="h-4 w-4" />
                  </span>
                </button>
              )}
            </StageFrame>
            {/* سطران محجوزان تحت المسرح؛ وبملء الشاشة أفقيًا يأخذ ما بقي من عمود البداية بطوله ويُمرَّر إن زاد عليه */}
            <Caption
              text={screen.caption}
              lang={screen.lang}
              className={`h-[calc(2*0.875rem*1.75)] text-sm compact:mx-5 compact:my-1.5 compact:[grid-area:caption] wide:h-[calc(2*1rem*1.75)] wide:px-2 wide:text-base board:[grid-area:caption] board:landscape:h-auto board:landscape:max-h-full board:landscape:self-end board:landscape:pe-3.5 board:landscape:ps-4 board:landscape:pt-2.5 board:landscape:text-start board:landscape:text-[0.8125rem] board:portrait:mx-5 board:portrait:mt-2 ${
                boardChat ? "board:landscape:hidden" : ""
              }`}
              inert={covered}
            />
          </div>

          {boardChat ? null : (
            <div
              inert={covered}
              className="min-w-0 [grid-area:controls] board:landscape:flex board:landscape:min-h-0 board:landscape:flex-col board:landscape:pe-4 board:landscape:ps-3.5 board:portrait:mt-3 board:portrait:px-3"
            >
              {snapshot?.ended ? (
                <SessionEnded reason={snapshot.ended} onBack={screen.leave} />
              ) : controls ? (
                <ControlsBar
                  {...controls}
                  arrangement={arrangement}
                  progress={screen.progress}
                  stageHint={screen.stageHint}
                  askStatus={wide || statusInChat ? null : screen.askStatus}
                />
              ) : null}
            </div>
          )}

          {/* الألواح: عمود جانبي على `wide`؛ وفي غيره يذوب الغلاف (`contents`) فيأخذ كلٌّ خانته */}
          <aside className="contents wide:flex wide:min-h-0 wide:min-w-0 wide:flex-col wide:gap-3 wide:[grid-area:aside]">
            {chat.shown ? (
              <ChatPanel
                chat={chat}
                arrangement={arrangement}
                panel={chatPanel}
                status={statusInChat ? screen.askStatus : null}
                className="compact:col-start-1 compact:row-start-2 compact:row-end-5 board:[grid-area:chat] board:landscape:me-4 board:landscape:ms-3.5 board:portrait:mx-3"
              />
            ) : null}
            {slides.shown ? (
              <div inert={covered} className="compact:flex compact:min-h-0 compact:flex-col compact:px-2 compact:pb-2 compact:[grid-area:slides] wide:contents">
                <SlidesPane
                  slide={slides.slide}
                  url={slides.url}
                  explain={slides.explain}
                  layout={compact ? "strip" : slides.card ? "card" : "wide"}
                  pages={slides.pages}
                  onHide={slides.hide}
                  onShowAll={slides.showAll}
                />
              </div>
            ) : null}
          </aside>
        </div>
      </main>
    </>
  );
}

/** الدخول إلى السبورة بملء الشاشة والخروج منها. الدخول في ضغطة الطالب نفسها (شرط المتصفح لملء الشاشة)، ثم محاولة قفل الاتجاه
    أفقيًا (يرفضها أكثر المتصفحات خارج ملء الشاشة أو على الحاسوب: يُتجاهل الرفض). بلا Fullscreen API تملأ السبورة الصفحة نفسها
    ويخرج منها Escape. الخروج من ملء الشاشة بغير زرّنا (زرّ النظام أو Escape) يخرج من السبورة أيضًا.

    التركيز: كلٌّ من الزرّين يزول بالضغط عليه (زرّ الدخول يزول والسبورة تملأ، وزرّ الخروج يزول والترتيب يعود)، فيذهب التركيز إلى
    الآخر إن كان قد سقط إلى `body`. ولا يُنقل إلا بضغطة الطالب نفسه (الزرّ أو Escape): قلب الجهاز إلى السبورة وخروج المتصفح من
    ملء الشاشة لا يأخذان تركيزًا. */
function useFullBoard(
  { expanded, setExpanded }: BoardModel,
  enterRef: RefObject<HTMLButtonElement | null>,
  exitRef: RefObject<HTMLButtonElement | null>,
) {
  /* ملء الشاشة الذي طلبناه نحن، لا ما كان قبلنا */
  const ours = useRef(false);
  /* أيّ الزرّين يأخذ التركيز بعد أن يبدّل الترتيب شكله */
  const focusNext = useRef<RefObject<HTMLButtonElement | null> | null>(null);

  const leave = useCallback(() => {
    if (!ours.current) return;
    ours.current = false;
    /* الموصفة تتيح لـ`unlock` أن يرمي: لا يمنع ذلك الخروج من ملء الشاشة */
    try {
      orientation()?.unlock?.();
    } catch {
      /* لا شيء مقفول يُفتح */
    }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }, []);

  const enter = () => {
    focusNext.current = exitRef;
    setExpanded(true);
    const root = document.documentElement;
    if (document.fullscreenElement || !root.requestFullscreen) return;
    ours.current = true;
    root.requestFullscreen({ navigationUI: "hide" }).then(
      () => {
        /* خرج الطالب قبل أن يقبل المتصفح الطلب: لا يبقى ملء الشاشة ولا يُقفل الاتجاه */
        if (!ours.current) {
          document.exitFullscreen().catch(() => undefined);
          return;
        }
        orientation()?.lock?.("landscape").catch(() => undefined);
      },
      () => {
        ours.current = false;
      },
    );
  };

  const exit = () => {
    focusNext.current = enterRef;
    setExpanded(false);
    leave();
  };

  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next && (!document.activeElement || document.activeElement === document.body)) next.current?.focus();
  }, [expanded]);

  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement || !ours.current) return;
      ours.current = false;
      setExpanded(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [setExpanded]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || ours.current) return;
      focusNext.current = enterRef;
      setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, setExpanded, enterRef]);

  /* مغادرة الحصة: لا يبقى ملء الشاشة ولا قفل الاتجاه */
  useEffect(() => leave, [leave]);

  return { enter, exit };
}

/** `lock`/`unlock` ليسا في أنواع TypeScript لـ`ScreenOrientation` في كل الإصدارات، وغائبان في Safari */
function orientation() {
  return (window.screen as Screen & { orientation?: ScreenOrientation & { lock?: (to: "landscape") => Promise<void>; unlock?: () => void } })
    .orientation;
}
