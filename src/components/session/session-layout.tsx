"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { ExpandIcon, ShrinkIcon } from "@/components/becan/icons";
import { ChatPanel } from "./chat-panel";
import { ControlsBar } from "./controls-bar";
import { SessionEnded } from "./session-ended";
import { Outline } from "./session-outline";
import type { LayoutProps } from "./session-screen";
import { SlidesPane, largeSlideIn, slidesPlace, slidesSheetOpen } from "./slides-pane";
import { Caption, StageFrame, StageHeading } from "./stage-frame";
import { ExitButton, TopBar } from "./top-bar";
import { useFullBoard } from "./use-full-board";
import { isPortrait } from "./use-session-layout";
import { useSize } from "./use-size";

/* The running session's screen: one tree that places each part once, and a CSS grid arranges it by layout (`src/styles/session-layout.css`: the `session-*` classes with the variants of the five
   layout classes and of the full-screen board). The parts are in the same place in the tree in every layout, so the Stage's frame and the slides' document are not remounted when the layout changes
   (a rotation, a window resize, full screen) or when the chat opens. Here is what is drawn in each and who takes what; the positions and sizes are in the styles file.

   - `wide`: the top bar, the outline column (72px) with its floating panel, the Stage column (the Stage at the size the height gives it, the spoken text and the dock), and the slides rail. The chat
     takes the rail's place at the same width.
   - `tablet`: the top bar, the Stage at the page's width, the spoken text, the slides strip and the dock.
   - `phone` and `short-phone`: the top bar, the Stage at the page's width, the slides strip (or its one-line bar) and the bottom bar. No spoken text on a phone.
   - On these three the chat is a sheet over everything under the Stage.
   - `phone-landscape`: no top bar; the start column (exit, position and title, the Slides button), the Stage at the full height, and the controls column. The chat takes the place of the two columns.
   - `board` the full-screen board, only from its button on the Stage: horizontally the start column (the way out, the topic title, and the spoken text), the board at the full height, and the buttons
     column; the chat takes the place of the two columns. Vertically (the device was not flipped and the browser did not accept the orientation lock) the board is at the screen's width
     in its middle and the buttons are under it. The slides are not drawn. */

export function SessionLayout({ screen, view, chatPanel }: LayoutProps) {
  const t = useTranslations("Session");
  const { arrangement, snapshot, chat, slides, outline, controls, board } = screen;
  /* The two buttons that swap focus (`useFullBoard`) */
  const enterButton = useRef<HTMLButtonElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const fullBoard = useFullBoard(board, enterButton, exitButton);
  const portrait = isPortrait(arrangement);
  const beside = arrangement === "phone-landscape";
  const full = arrangement === "board";
  /* The height left for the slides between the Stage and the controls: enough for the strip, or the one-line bar */
  const [slidesRoom, room] = useSize();
  const place = slidesPlace(arrangement, room.height);
  const largeIn = largeSlideIn(arrangement, place);
  const sheet = !slides.covered && slidesSheetOpen(place, largeIn, slides.view);
  /* What a sheet covers is out of focus and out of the accessibility tree while it is open: everything under the Stage on an upright page, and the start column on a phone on its side */
  const covered = portrait && (chat.shown || sheet);
  /* The chat takes the place of the columns beside the Stage: their buttons are gone, and the title (the screen's `h1`) stays for the screen reader */
  const columns = !chat.shown;
  const exit = screen.over ? "leave" : "end";

  return (
    <>
      {portrait || arrangement === "wide" ? (
        <TopBar
          phase={screen.phase}
          courseName={screen.courseName}
          chapterNo={screen.chapterNo}
          supportHint={screen.supportHint}
          exit={exit}
          onExit={screen.requestExit}
          session={{ arrangement, kicker: screen.heading.kicker, title: screen.heading.title, lang: screen.lang }}
        />
      ) : null}
      {/* `relative`: the slides' sheets are placed in it */}
      <main ref={view} className="session-main relative min-h-0 flex-1 [container-type:size]">
        <div
          className="session-grid grid h-full"
          data-chat={chat.shown ? "" : undefined}
          data-answer={slides.hidden ? "" : undefined}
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

          {beside || full ? (
            <div inert={beside && sheet} className="session-head flex gap-2.5 [grid-area:head]">
              {beside && columns ? <ExitButton exit={exit} onExit={screen.requestExit} className="-ms-2" /> : null}
              {full ? (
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
              <StageHeading kicker={screen.heading.kicker} title={screen.heading.title} lang={screen.lang} beside />
            </div>
          ) : null}

          {/* The Stage and its spoken text. On `wide` one cell: the frame is the largest that fits with the text under it (it is contained by its size, so it shrinks and is not cropped if the dock
              grows). Otherwise the wrapper dissolves (`contents`) so each has its own cell */}
          <div className="session-stage-column contents">
            <StageFrame stage={screen.stage} className="session-stage shrink-0 [aspect-ratio:var(--stage-ratio,4/3)]">
              {full ? null : (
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
            {screen.captioned ? (
              <Caption text={screen.caption} lang={screen.lang} className="session-caption h-[calc(2*0.875rem*1.75)] text-sm" inert={covered} />
            ) : null}
          </div>

          {(beside || full) && !columns ? null : (
            <div inert={covered} className="session-controls min-w-0 [grid-area:controls]">
              {snapshot?.ended ? (
                <SessionEnded reason={snapshot.ended} arrangement={arrangement} onBack={screen.leave} />
              ) : controls ? (
                <ControlsBar {...controls} arrangement={arrangement} progress={screen.progress} />
              ) : null}
            </div>
          )}

          <aside className="contents">
            {chat.shown ? <ChatPanel chat={chat} arrangement={arrangement} panel={chatPanel} /> : null}
            {/* Always in the tree: where they have no place, or are under the chat, they are not drawn or not reachable, and the document and the feed's scroll stay */}
            <div ref={slidesRoom} inert={slides.covered} data-hidden={slides.hidden ? "" : undefined} className="session-slides">
              <SlidesPane
                slide={slides.slide}
                url={slides.url}
                explain={slides.explain}
                place={place}
                large={largeIn}
                pages={slides.pages}
                live={screen.phase === "live"}
                view={slides.view}
                covered={slides.covered}
              />
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
