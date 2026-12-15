import { getTranslations } from "next-intl/server";

/* The loading skeleton: plain blocks where the content will arrive, built from tokens only: no new design language and no spinner.

   The block pulses gently for anyone who has not asked for reduced motion, and stays still for anyone who has (`motion-safe`).
   Every block is `aria-hidden`: what a screen reader gets is one polite announcement (`LoadingStatus`), not dozens of blocks.
   The dimensions come from the real page so the page does not jump when the content arrives; each page puts its skeleton in a `loading.tsx` beside it. */

/* `tone="surface"` is for the dark surface (the session): `bg-tint-aubergine` would be glaringly light on it, so the block is colored with `bg-surface`. */
const TONES = { default: "bg-tint-aubergine", surface: "bg-surface" } as const;

export function Skeleton({ className = "", tone = "default" }: { className?: string; tone?: keyof typeof TONES }) {
  return <div aria-hidden="true" className={`rounded-md ${TONES[tone]} motion-safe:animate-pulse ${className}`} />;
}

/* One polite announcement (`role="status"` = `aria-live="polite"`) for the screen reader, invisible to sighted users. */
export async function LoadingStatus() {
  const t = await getTranslations("Loading");
  return <p role="status" className="sr-only">{t("status")}</p>;
}
