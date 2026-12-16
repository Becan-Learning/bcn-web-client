"use client";

import { useState, type ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Page } from "react-pdf";
import { ArrowBack, ArrowForward } from "@/components/becan/icons";
import { slideRatio } from "@/lib/session/slides";
import { useSize } from "./use-size";

/** One slide as large as its place allows, whole and without scrolling, with previous and next under it: what the full-screen view (`SlidesZoom`) and the phone's sheet (`LargeSlideSheet`) both hold */
export function LargeSlide({ page, numPages, ratio: fileRatio, onGo }: {
  page: number;
  numPages: number;
  /** The file's aspect ratio: used until the page's own is read */
  ratio: number;
  onGo: (page: number) => void;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const [boxRef, box] = useSize();
  const [own, setOwn] = useState<{ page: number; ratio: number } | null>(null);
  const ratio = own?.page === page ? own.ratio : fileRatio;
  /* The smaller of the two widths: the place's, or what its height allows, minus the frame's edge (2px on each side) */
  const width = Math.max(0, Math.floor(Math.min(box.width - 4, (box.height - 4) * ratio)));
  return (
    <>
      <div ref={boxRef} dir="ltr" className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
        {width > 0 ? (
          <span className="block overflow-hidden rounded-lg border-2 border-warmth bg-panel">
            <Page
              pageNumber={page}
              width={width}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              loading={null}
              onLoadSuccess={(pdfPage) => {
                if (pdfPage.originalWidth > 0 && pdfPage.originalHeight > 0) setOwn({ page, ratio: slideRatio(pdfPage.originalWidth, pdfPage.originalHeight) });
              }}
            />
          </span>
        ) : null}
      </div>
      {/* Under the slide, within thumb reach (pattern 10). Previous at the start of the row and next at its end. */}
      <div className="flex shrink-0 items-center justify-center gap-4 pt-2">
        <Step label={t("Slides.previous")} disabled={page <= 1} onClick={() => onGo(page - 1)}>
          <ArrowBack className="h-5 w-5" />
        </Step>
        <p aria-live="polite" className="min-w-20 text-center text-sm font-semibold text-ink">
          {t("Slides.pageOf", { number: number(page), total: number(numPages) })}
        </p>
        <Step label={t("Slides.next")} disabled={page >= numPages} onClick={() => onGo(page + 1)}>
          <ArrowForward className="h-5 w-5" />
        </Step>
      </div>
    </>
  );
}

function Step({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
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
