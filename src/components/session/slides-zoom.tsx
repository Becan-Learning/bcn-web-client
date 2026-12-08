"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import { Dialog } from "radix-ui";
import { ArrowBack, ArrowForward, ShrinkIcon } from "@/components/becan/icons";
import { slideRatio, zoomKeyTarget, type ExplainTarget } from "@/lib/session/slides";
import { focusAskOrPause } from "./focus-fallback";
import { ExplainButton } from "./slide-thumb";
import { useSize } from "./slides-observers";

/** السلايد مكبَّرًا فوق الشاشة (نافذة Radix: حبس التركيز وEscape والبوابة)، في كل أشكال اللوح. يتّسع كاملًا بلا تمرير، والتنقّل
    تحته في متناول الإبهام، والأسهم تتبع لغة الواجهة (`zoomKeyTarget`). يبقى مركَّبًا ما دام اللوح (ومقاسه معه)، فيُفتح ثانيةً بمقاسه
    بلا إطار فارغ. `zoom` الصفحة المكبَّرة، أو null مغلقًا. */
export function SlidesZoom({
  zoom,
  numPages,
  ratio,
  target,
  onRatio,
  onGo,
  onClose,
  onExplain,
}: {
  zoom: number | null;
  numPages: number;
  /** نسبة السلايد المكبَّر (نسبته هو إن قُرئت، وإلا نسبة الملف) */
  ratio: number;
  /** «اشرح السلايد» للصفحة المكبَّرة، أو null فلا زرّ */
  target: ExplainTarget | null;
  /** نسبة الصفحة المكبَّرة حين تُقرأ */
  onRatio: (ratio: number) => void;
  /** إلى صفحة (يحصرها اللوح في الملف) */
  onGo: (page: number) => void;
  onClose: () => void;
  /** «اشرح السلايد»: يغلق التكبير ثم يقفز */
  onExplain: (target: ExplainTarget) => void;
}) {
  const t = useTranslations("Session");
  const locale = useLocale();
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [zoomRef, zoomBox] = useSize();
  /* السلايد المكبَّر يتّسع كاملًا بلا تمرير: أصغر العرضين، عرض الحاوية
     أو ما يسمح به ارتفاعها — ناقص حدّ الإطار (2px من كل جهة) */
  const zoomWidth = Math.max(
    0,
    Math.floor(Math.min(zoomBox.width - 4, (zoomBox.height - 4) * ratio)),
  );
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return (
    <Dialog.Root
      open={zoom !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <Dialog.Portal>
        <div data-theme="dark" data-surface="session" className="text-ink">
          <Dialog.Content
            aria-describedby={undefined}
            /* السلايدات زالت والتكبير مفتوح (قُلب الجهاز إلى السبورة بملء الشاشة): البطاقة التي يعود إليها التركيز زالت معها */
            onCloseAutoFocus={(e) => {
              if (mounted.current) return;
              e.preventDefault();
              focusAskOrPause();
            }}
            onKeyDown={(e) => {
              if (zoom === null) return;
              const target = zoomKeyTarget(e.key, locale, zoom, numPages);
              if (target === null) return;
              e.preventDefault();
              onGo(target);
            }}
            className="fixed inset-0 z-50 flex flex-col bg-ground/90 p-4 backdrop-blur-sm"
          >
            {/* العدّاد المرئي واحد — تحت السلايد قرب الإبهام؛ العنوان للقارئ الصوتي */}
            <div className="mx-auto flex w-full max-w-5xl items-center justify-end gap-3 pb-2">
              {target ? (
                <span className="me-auto">
                  <ExplainButton target={target} onClick={() => onExplain(target)} />
                </span>
              ) : null}
              <Dialog.Title className="sr-only">
                {t("Slides.slideOf", { number: number(zoom ?? 1), total: number(numPages) })}
              </Dialog.Title>
              <Dialog.Close
                aria-label={t("Slides.closeZoom")}
                className="flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 transition-colors hover:bg-surface hover:text-ink pointer-fine:md:h-8 pointer-fine:md:w-8"
              >
                <ShrinkIcon className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <div
              ref={zoomRef}
              dir="ltr"
              className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center overflow-hidden"
            >
              {zoom !== null && zoomWidth > 0 ? (
                <span className="block overflow-hidden rounded-xl border-2 border-warmth bg-panel">
                  <Page
                    pageNumber={zoom}
                    width={zoomWidth}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                    loading={null}
                    onLoadSuccess={(pg) => {
                      if (pg.originalWidth > 0 && pg.originalHeight > 0) {
                        onRatio(slideRatio(pg.originalWidth, pg.originalHeight));
                      }
                    }}
                  />
                </span>
              ) : null}
            </div>

            {/* التنقّل تحت السلايد — في متناول الإبهام (نمط 10).
                السابقة في بداية السطر والتالية في نهايته. */}
            {zoom !== null ? (
              <div className="mx-auto flex w-full max-w-5xl items-center justify-center gap-4 pt-3">
                <ZoomNav
                  label={t("Slides.previous")}
                  disabled={zoom <= 1}
                  onClick={() => onGo(zoom - 1)}
                >
                  <ArrowBack className="h-5 w-5" />
                </ZoomNav>
                <p aria-live="polite" className="min-w-20 text-center text-sm font-semibold text-ink">
                  {t("Slides.pageOf", { number: number(zoom), total: number(numPages) })}
                </p>
                <ZoomNav
                  label={t("Slides.next")}
                  disabled={zoom >= numPages}
                  onClick={() => onGo(zoom + 1)}
                >
                  <ArrowForward className="h-5 w-5" />
                </ZoomNav>
              </div>
            ) : null}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ZoomNav({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      aria-label={label}
      title={label}
      aria-disabled={disabled ? true : undefined}
      className={`flex h-11 w-11 items-center justify-center rounded-pill border border-line transition-colors ${
        disabled ? "text-ink-2 opacity-45" : "bg-surface text-ink hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}
