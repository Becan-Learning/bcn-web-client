"use client";

import { useFormatter, useTranslations } from "next-intl";
import { motion } from "motion/react";
import { useRouter } from "@/i18n/navigation";
import { QuotaBlock } from "@/components/becan/quota";
import type { UsedUpQuota } from "@/lib/allowance/presentation";
import { TopBar } from "./top-bar";
import { useReducedMotion } from "./use-reduced-motion";

/* The shell — the dark session surface, and the entrance is a 250ms fade. `style` carries the CSS variables the whole screen needs (the stage ratio), and `board` is the full-screen
   board (`data-board`, the `board:` variant in CSS, which silences `compact:` and `wide:` beneath it) */
export function SessionShell({
  children,
  reduce,
  style,
  board = false,
}: {
  children: React.ReactNode;
  reduce: boolean;
  style?: React.CSSProperties;
  board?: boolean;
}) {
  return (
    <motion.div
      data-theme="dark"
      data-surface="session"
      data-board={board ? "" : undefined}
      style={style}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="relative flex h-dvh flex-col bg-ground text-ink"
    >
      {children}
    </motion.div>
  );
}

export function SessionUsedUp({ courseName, courseSlug, chapterNo, chapterTitle, quota }: {
  courseName: string;
  courseSlug: string;
  chapterNo: number;
  chapterTitle: string;
  quota: UsedUpQuota;
}) {
  const t = useTranslations("Session");
  const router = useRouter();
  const reduce = useReducedMotion();
  const onExit = () => router.push(`/c/${courseSlug}`);

  return (
    <SessionShell reduce={reduce}>
      <TopBar phase="idle" courseName={courseName} chapterNo={chapterNo} onExit={onExit} />
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 md:justify-center md:py-10">
        <h1 className="text-3xl font-bold text-ink md:text-4xl">{chapterTitle}</h1>
        <div className="mt-6"><QuotaBlock {...quota} surface="session" /></div>
        <div className="mt-auto pt-8 md:mt-0">
          <button type="button" onClick={onExit}
            className="inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2">
            {t("backCourse")}
          </button>
        </div>
      </main>
    </SessionShell>
  );
}

/* A published Chapter without Base content on the network yet: «قريبًا» (Coming soon), and no session is opened for it so no time is deducted (architecture §11). */
export function SessionComingSoon({ courseName, courseSlug, chapterNo, chapterTitle }: {
  courseName: string;
  courseSlug: string;
  chapterNo: number;
  chapterTitle: string;
}) {
  const t = useTranslations("Session");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { numberingSystem: "latn" });
  const router = useRouter();
  const reduce = useReducedMotion();
  const onExit = () => router.push(`/c/${courseSlug}`);

  return (
    <SessionShell reduce={reduce}>
      <TopBar phase="idle" courseName={courseName} chapterNo={chapterNo} onExit={onExit} />
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col overflow-y-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 md:justify-center md:py-10">
        <p className="text-sm text-ink-2">{t("chapter", { number: number(chapterNo) })}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink md:text-4xl">{chapterTitle}</h1>
        <p role="status" className="mt-6 text-xl font-bold text-ink">{t("comingSoonTitle")}</p>
        <p className="mt-2 max-w-measure leading-base text-ink-2">{t("comingSoonHint")}</p>
        <div className="mt-auto pt-8 md:mt-8">
          <button type="button" onClick={onExit}
            className="inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-6 font-semibold text-ink hover:bg-surface-2">
            {t("backCourse")}
          </button>
        </div>
      </main>
    </SessionShell>
  );
}
