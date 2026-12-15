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

/* The running session's screen: one tree that places each part once, and a CSS grid arranges it by arrangement (`src/styles/session-layout.css`: `session-*`
   classes with the `compact`, `wide` and `board` variants, and the full-screen board horizontal or vertical). The parts are in the same place in the tree in every
   arrangement, so the stage frame and the slides viewer are not remounted when the arrangement changes (device flip, window enlarge, full screen). Here is what is drawn
   in each arrangement and who takes what; the positions and sizes are in the styles file.

   - `compact`: the top bar for orientation (exit, the student's position and the topic title, and the rest of the session), the board at the column's width at the engine's ratio
     with the full-screen button in its corner, the spoken text under it in a reserved space, then the slides card with its bar, and the bottom bar. The chat is a sheet that stands
     directly under the board, covering what is below it while the drawn live answer stays visible, and the outline is a sheet from the bottom. On a portrait tablet the same column
     is in the middle of the screen and its width does not exceed `--container-session-column`, and the board does not take from the height what the parts below it need.
   - `wide`: the top bar with its information, the fixed outline column (72px) with its floating panel, the stage column (the title above it, and the spoken text and the surface
     under it) at the stage's own width, and the slides or chat column; no side column centers the stage with what remains.
   - `board` the full-screen board: horizontally the start column (exit for whoever entered with the button, the topic title, and the spoken text), the board at the full
     height, and the buttons column; the chat takes the place of the two columns. Vertically (the device was not flipped and the browser did not accept the orientation lock) the board is at the screen's width
     in its middle and the buttons are under it. */

export function SessionLayout({ screen, view, chatPanel }: LayoutProps) {
  const t = useTranslations("Session");
  const { arrangement, snapshot, chat, slides, outline, controls, board } = screen;
  /* The two buttons that swap focus (`useFullBoard`) */
  const enterButton = useRef<HTMLButtonElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const fullBoard = useFullBoard(board, enterButton, exitButton);
  const compact = arrangement === "compact";
  const wide = arrangement === "wide";
  const boardChat = arrangement === "board" && chat.shown;
  const heading = <StageHeading kicker={screen.heading.kicker} title={screen.heading.title} lang={screen.lang} />;
  /* The «اسأل» (Ask) status in one place: above the stage on `wide`, in the chat panel when it covers the bar, otherwise in the bar */
  const statusInChat = !wide && chat.shown;
  /* On `compact` the chat sheet covers what is under the board: out of focus and out of the accessibility tree while it is open */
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
        {/* The panels' state for the grid: a side column on `wide`, and the chat takes the place of the two columns in the full-screen board */}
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
            /* `wide`: the student's position and the topic title above the stage, and at the end of the line the question state or the hint to tap the board. `board`: exit
               from full screen (for whoever entered with the button) and the title; the chat takes the column's place horizontally, so the title (the screen's `h1`) stays for the screen reader */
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

          {/* The stage and its spoken text. On `wide` one cell: the frame is the largest that fits after the text under it (it is contained by its size so it is not cropped if what is
              above or below it grows) and the text is attached to it. Otherwise the wrapper dissolves (`contents`) so each has its own cell: on `compact` the frame is at the column's width and does not take
              from the height what is under it, and the chat covers the text; and in horizontal full screen the frame is at its column's width (from the height) in its middle and the text is in
              the start column */}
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
            {/* Two reserved lines under the stage; and in horizontal full screen it takes what remains of the start column at its full length and scrolls if it grows beyond it */}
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

          {/* The panels: a side column on `wide`; otherwise the wrapper dissolves (`contents`) so each takes its cell */}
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

/** Entering the full-screen board and leaving it. Entering is in the student's own press (the browser's condition for full screen), then an attempt to lock the orientation
    to horizontal (most browsers reject it outside full screen or on desktop: the rejection is ignored). Without the Fullscreen API the board fills the page itself
    and Escape leaves it. Leaving full screen by something other than our button (the system button or Escape) leaves the board too.

    Focus: each of the two buttons disappears when pressed (the enter button disappears as the board fills, and the exit button disappears as the arrangement returns), so focus goes to
    the other if it fell to `body`. And it is moved only by the student's own press (the button or Escape): flipping the device to the board and the browser leaving
    full screen do not take focus. */
function useFullBoard(
  { expanded, setExpanded }: BoardModel,
  enterRef: RefObject<HTMLButtonElement | null>,
  exitRef: RefObject<HTMLButtonElement | null>,
) {
  /* The full screen we asked for, not one that was there before us */
  const ours = useRef(false);
  /* Which of the two buttons takes focus after the arrangement changes its shape */
  const focusNext = useRef<RefObject<HTMLButtonElement | null> | null>(null);

  const leave = useCallback(() => {
    if (!ours.current) return;
    ours.current = false;
    /* The spec lets `unlock` throw: that does not prevent leaving full screen */
    try {
      orientation()?.unlock?.();
    } catch {
      /* Nothing locked to unlock */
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
        /* The student left before the browser accepted the request: neither full screen nor the orientation lock stays */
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

  /* Leaving the session: neither full screen nor the orientation lock stays */
  useEffect(() => leave, [leave]);

  return { enter, exit };
}

/** `lock`/`unlock` are not in TypeScript's types for `ScreenOrientation` in every version, and are absent in Safari */
function orientation() {
  return (window.screen as Screen & { orientation?: ScreenOrientation & { lock?: (to: "landscape") => Promise<void>; unlock?: () => void } })
    .orientation;
}
