"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { ExpandIcon, ShrinkIcon } from "@/components/becan/icons";
import { ChatPanel } from "./chat-panel";
import { ControlsBar } from "./controls-bar";
import { SessionEnded } from "./session-ended";
import { Outline } from "./session-outline";
import type { BoardModel, LayoutProps } from "./session-screen";
import { SlidesPane, slidesShape } from "./slides-pane";
import { Caption, StageFrame, StageHeading } from "./stage-frame";
import { TopBar } from "./top-bar";

/* شاشة الحصة الجارية: شجرة واحدة تضع كل جزء مرة واحدة، وشبكة CSS ترتّبها بحسب الترتيب (`src/styles/session-layout.css`: أصناف
   `session-*` بمتغيّرات `compact` و`wide` و`board`، والسبورة بملء الشاشة أفقيًا أو رأسيًا). الأجزاء في المكان نفسه من الشجرة في كل
   ترتيب، فلا يُعاد تركيب إطار المسرح ولا عارض السلايدات حين يتبدّل الترتيب (قلب الجهاز، تكبير النافذة، ملء الشاشة). هنا ما يُرسم
   في كل ترتيب ومن يأخذ ماذا؛ والمواضع والمقاسات في ملف الأنماط.

   - `compact`: الشريط العلوي للتوجّه (الخروج، وموضع الطالب وعنوان الموضوع، والباقي من الحصة)، والسبورة بعرض العمود بنسبة المحرّك
     وزرّ ملء الشاشة في زاويتها، والنصّ المنطوق تحتها بمكان محجوز، ثم بطاقة السلايدات بشريطها، والشريط السفلي. المحادثة ورقة تقف
     تحت السبورة مباشرة فتغطّي ما تحتها وتبقى الإجابة الحيّة المرسومة ظاهرة، والفهرس ورقة من الأسفل. على التابلت الرأسي العمود
     نفسه في وسط الشاشة لا يتجاوز عرضه (`--container-session-column`)، والسبورة لا تأخذ من الارتفاع ما يحتاجه ما تحتها.
   - `wide`: الشريط العلوي بمعلوماته، وعمود الفهرس الثابت (72px) ولوحه الطافي، وعمود المسرح (العنوان فوقه، والنصّ المنطوق والسطح
     تحته) بعرض المسرح نفسه، وعمود السلايدات أو المحادثة؛ بلا عمود جانبي يتوسّط المسرح ما بقي.
   - `board` السبورة بملء الشاشة: أفقيًا عمود البداية (الخروج لمن دخلها بالزرّ، وعنوان الموضوع، والنصّ المنطوق) والسبورة بكل
     الارتفاع وعمود الأزرار؛ والمحادثة تأخذ مكان العمودين. رأسيًا (لم يُقلب الجهاز ولم يقبل المتصفح قفل الاتجاه) السبورة بعرض
     الشاشة في وسطها والأزرار تحتها. */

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
        className="session-main min-h-0 flex-1 [container-type:size]"
      >
        {/* حال الألواح للشبكة: عمود جانبي على `wide`، والمحادثة مكان العمودين في السبورة بملء الشاشة */}
        <div
          className="session-grid grid h-full"
          data-aside={slides.shown || chat.shown ? "" : undefined}
          data-chat={chat.shown ? "" : undefined}
        >
          {snapshot && outline ? (
            <Outline
              model={outline}
              arrangement={arrangement}
              snapshot={snapshot}
              lang={screen.lang}
              courseName={screen.courseName}
              chapterNo={screen.chapterNo}
            />
          ) : null}

          {compact ? null : (
            /* `wide`: موضع الطالب وعنوان الموضوع فوق المسرح، وفي نهاية السطر حالة السؤال أو تلميح النقر على السبورة. `board`: الخروج
               من ملء الشاشة (لمن دخلها بالزرّ) والعنوان؛ والمحادثة تأخذ مكان العمود أفقيًا فيبقى العنوان (`h1` الشاشة) لقارئ الشاشة */
            <div className="session-head flex gap-2.5 [grid-area:head]">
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
          <div className="session-stage-column contents">
            <StageFrame stage={screen.stage} className="session-stage shrink-0 [aspect-ratio:var(--stage-ratio,4/3)]">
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
              className="session-caption h-[calc(2*0.875rem*1.75)] text-sm"
              inert={covered}
            />
          </div>

          {boardChat ? null : (
            <div
              inert={covered}
              className="session-controls min-w-0 [grid-area:controls]"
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
          <aside className="session-aside contents">
            {chat.shown ? (
              <ChatPanel
                chat={chat}
                arrangement={arrangement}
                panel={chatPanel}
                status={statusInChat ? screen.askStatus : null}
                className="session-chat"
              />
            ) : null}
            {slides.shown ? (
              <div inert={covered} className="session-slides">
                <SlidesPane
                  slide={slides.slide}
                  url={slides.url}
                  explain={slides.explain}
                  shape={slidesShape(arrangement, slides.card)}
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
