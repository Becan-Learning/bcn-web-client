"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import type { Lang, SessionSnapshot } from "@becan/player";
import { CloseIcon } from "@/components/becan/icons";
import type { AskFlow, AskState, ChatTurn } from "@/lib/session/ask-flow";
import type { TutorLink } from "@/lib/session/tutor-link";

/* صندوق «اسأل» (W4): صندوق كتابة في شريط التحكّم، والشريحة المحدّدة بالنقر على المسرح، ومحادثة النقاش فوق الشريط.

   النيّة تأتي من تركيز الصندوق لا من النقر على المسرح (ADR 0003): التركيز يوقف الشرح ويطلب المدرّس. ما يكتبه الطالب
   بأي لغة (`dir="auto"`)، وما يقوله المدرّس بلغة الحصة. لا نصّ ثابت هنا: كله من `messages/`. */

const EMPTY: AskState = { turns: [] };
const never = () => () => {};

/** حالة المحادثة من الإطار؛ قبل أن يُنشأ الإطار (يُحمَّل عقد الغرفة أولًا) محادثة فارغة */
export function useAskState(flow: AskFlow | null): AskState {
  return useSyncExternalStore(flow?.subscribe ?? never, flow?.state ?? (() => EMPTY), () => EMPTY);
}

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill bg-pressable px-6 font-semibold text-on-pressable disabled:opacity-60";

export function AskComposer({
  flow,
  link,
  snapshot,
}: {
  flow: AskFlow;
  link: TutorLink;
  snapshot: SessionSnapshot;
}) {
  const t = useTranslations("Session.ask");
  const [text, setText] = useState("");
  const linkState = useSyncExternalStore(link.subscribe, link.state, link.state);
  const chip = snapshot.chip;
  const canSend = text.trim() !== "" || chip !== null;
  const chipLabel = chip ? chip.text.trim() || chip.meaning || t("chipFallback") : "";

  return (
    <form
      aria-label={t("form")}
      noValidate
      className="flex min-w-[14rem] flex-1 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (flow.send(text)) setText("");
      }}
    >
      {chip ? (
        <div className="flex">
          <span className="inline-flex max-w-full items-center gap-1 rounded-pill border border-line bg-surface-2 ps-3 text-sm text-ink">
            <span className="sr-only">{t("chipAbout")}</span>
            <span dir="auto" className="min-w-0 max-w-[16rem] truncate">{chipLabel}</span>
            <button
              type="button"
              aria-label={t("removeChip", { text: chipLabel })}
              onClick={() => flow.removeChip()}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:text-ink"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </span>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t("label")}</span>
          <input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              flow.typing();
            }}
            onFocus={() => flow.focus()}
            dir="auto"
            autoComplete="off"
            enterKeyHint="send"
            placeholder={chip ? t("placeholderChip") : t("placeholder")}
            className="h-12 w-full min-w-0 rounded-pill border border-line bg-ground px-4 text-ink placeholder:text-ink-2"
          />
        </label>
        <button type="submit" disabled={!canSend} className={PRIMARY}>{t("send")}</button>
      </div>
      <p role="status" className="min-h-0 text-sm text-ink-2 empty:hidden">
        {linkState.state === "getting-ready"
          ? t("gettingReady")
          : linkState.state === "failed"
            ? t(`failed.${linkState.failure}`)
            : null}
      </p>
    </form>
  );
}

export function AskTranscript({
  turns,
  lang,
  onRetry,
  className,
}: {
  turns: ChatTurn[];
  lang: Lang;
  onRetry: (turn: number) => void;
  className?: string;
}) {
  const t = useTranslations("Session.ask");
  const list = useRef<HTMLOListElement>(null);
  /* الأحدث ظاهر: المحادثة تنزل إلى آخرها مع كل ردّ */
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [turns]);
  if (turns.length === 0) return null;
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <ol ref={list} role="log" aria-label={t("transcript")} aria-live="polite" className={`flex flex-col gap-2 overflow-y-auto ${className ?? ""}`}>
      {turns.map((turn) => (
        <li key={turn.turn} className="flex flex-col gap-2">
          <div className="max-w-[85%] self-start rounded-lg bg-surface-2 px-3 py-2 text-ink">
            <span className="sr-only">{t("you")}: </span>
            {turn.chip ? (
              <span dir="auto" className="mb-1 block text-sm text-ink-2">
                <span className="sr-only">{t("chipAbout")}: </span>
                {turn.chip.text.trim() || turn.chip.meaning || t("chipFallback")}
              </span>
            ) : null}
            <span dir="auto" className="whitespace-pre-wrap break-words">{turn.text}</span>
          </div>
          {turn.state === "handled" ? null : (
            <div className="max-w-[85%] self-end rounded-lg border border-line bg-surface px-3 py-2 text-ink">
              <span className="sr-only">{t("tutor")}: </span>
              <TutorLine turn={turn} lang={lang} dir={dir} onRetry={onRetry} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function TutorLine({ turn, lang, dir, onRetry }: { turn: ChatTurn; lang: Lang; dir: "rtl" | "ltr"; onRetry: (turn: number) => void }) {
  const t = useTranslations("Session.ask");
  if (turn.state === "waiting") return <span className="text-ink-2">{t("waiting")}</span>;
  if (turn.state === "answering") return <span className="text-ink-2">{t("answering")}</span>;
  if (turn.state === "refused" && turn.refusal) return <span>{t(`refused.${turn.refusal}`)}</span>;
  if (turn.state === "failed") {
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span>{t(`failed.${turn.failure ?? "unavailable"}`)}</span>
        {turn.failure !== "closed" && turn.failure !== "signed-out" ? (
          <button type="button" onClick={() => onRetry(turn.turn)} className="min-h-11 rounded-pill border border-line bg-surface px-4 font-semibold text-ink hover:bg-surface-2">
            {t("retry")}
          </button>
        ) : null}
      </span>
    );
  }
  return (
    <>
      <span lang={lang} dir={dir} className="whitespace-pre-wrap break-words">{turn.answer}</span>
      {turn.interrupted ? <span className="mt-1 block text-sm text-ink-2">{t("interrupted")}</span> : null}
    </>
  );
}
