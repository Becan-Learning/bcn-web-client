"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { Lang, SessionSnapshot } from "@becan/player";
import { CloseIcon, MicIcon } from "@/components/becan/icons";
import type { AskFlow, AskState, ChatTurn, ControlSummary, VoiceFailure } from "@/lib/session/ask-flow";
import type { TutorLink } from "@/lib/session/tutor-link";

/* «اسأل» (W4): صندوق كتابة في لوح المحادثة (يُفتح من زرّ «اكتب» في الشريط، وينفتح وحده حين ينقر الطالب جزءًا من المسرح أو
   يبدأ نقاش)، والشريحة المحدّدة بالنقر على المسرح، ومحادثة النقاش فوق الصندوق.

   «اسأل بالصوت» (W6): زرّ «اسأل» في كبسولة الشريط؛ يوقف الشرح ويجهّز المدرّس والإذن («نجهّز…») ثم تصير الكبسولة «أرسل
   سؤالك» و«ألغِ» والمايك حيّ. أخطاء المايك (الإذن، لا جهاز) تُقال في سطر الحالة فوق الكبسولة والكتابة بديلها دائمًا.

   السقف (W8): بنفاد الإجابات الحيّة (أو رفض الوقت والإغلاق، `AskState.blocked`) يُعطَّل الصندوق وزرّا «اسأل» و«أرسل» وتُقال
   السبب في منطقة الحالة، وسقفٌ معروف العدد يظهر عدّه تحت الصندوق («باقي لك…»؛ بلا سقف لا شيء). «كمّل» وأدوات الشريط
   الأخرى خارج هذا المكوّن فتبقى تعمل.

   النيّة تأتي من تركيز الصندوق لا من النقر على المسرح (ADR 0003): التركيز يوقف الشرح ويطلب المدرّس. ما يكتبه الطالب
   بأي لغة (`dir="auto"`)، وما يقوله المدرّس بلغة الحصة. لا نصّ ثابت هنا: كله من `messages/`. */

const EMPTY: AskState = { turns: [], voice: { phase: "idle" }, blocked: null };
const never = () => () => {};

/** حالة المحادثة من الإطار؛ قبل أن يُنشأ الإطار (يُحمَّل عقد الغرفة أولًا) محادثة فارغة */
export function useAskState(flow: AskFlow | null): AskState {
  return useSyncExternalStore(flow?.subscribe ?? never, flow?.state ?? (() => EMPTY), () => EMPTY);
}

const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-pill border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2";

type AskT = ReturnType<typeof useTranslations<"Session.ask">>;

/** سبب فشل السؤال المنطوق بنصّه: أخطاء المايك تحت `voice.failed` وأخطاء الرابط تحت `failed` (نصوص W4) */
function failureText(t: AskT, failure: VoiceFailure): string {
  switch (failure) {
    case "denied":
    case "no-device":
    case "busy":
    case "not-ready":
      return t(`voice.failed.${failure}`);
    case "closed":
    case "unavailable":
    case "timeout":
    case "signed-out":
      return t(`failed.${failure}`);
  }
}

/** هل السؤال المنطوق في التجهيز أو الإصغاء؟ حينها يحلّ «ألغِ» و«أرسل سؤالك» محلّ أدوات الكبسولة */
export function isVoiceBusy(state: AskState): boolean {
  return state.voice.phase === "getting-ready" || state.voice.phase === "listening";
}

/** «اسأل» في الكبسولة: السؤال بالصوت (W6). كهرماني حين لا يطلب الموقف زرًّا كهرمانيًا غيره (كالشريط القديم). */
export function AskVoiceButton({ flow, primary }: { flow: AskFlow; primary: boolean }) {
  const t = useTranslations("Session.ask");
  const { blocked } = useAskState(flow);
  return (
    <button
      type="button"
      data-ask="mic"
      onClick={() => flow.listen()}
      disabled={blocked !== null}
      aria-label={t("voice.ask")}
      title={t("voice.ask")}
      className="group/ask flex h-11 shrink-0 items-center justify-center rounded-pill focus-visible:outline-none pointer-fine:md:h-8"
    >
      <span
        className={`inline-flex h-[34px] items-center justify-center gap-1 rounded-pill px-2.5 text-sm font-semibold transition-[transform,background-color] group-focus-visible/ask:outline-2 group-focus-visible/ask:outline-offset-2 group-focus-visible/ask:outline-ring group-disabled/ask:opacity-45 motion-safe:group-enabled/ask:group-active/ask:scale-95 md:h-8 [&_svg]:h-[18px] [&_svg]:w-[18px] md:[&_svg]:h-4 md:[&_svg]:w-4 ${
          primary ? "bg-pressable text-on-pressable group-enabled/ask:group-hover/ask:bg-pressable/90" : "border border-line text-ink-2 group-enabled/ask:group-hover/ask:text-ink"
        }`}
      >
        <MicIcon />
        {t("voice.short")}
      </span>
    </button>
  );
}

/** أثناء السؤال المنطوق تصير الكبسولة: «ألغِ»، ومؤشّر الإصغاء، و«أرسل سؤالك» حين يصغي المدرّس. */
export function AskRecorder({ flow }: { flow: AskFlow }) {
  const t = useTranslations("Session.ask");
  const { voice } = useAskState(flow);
  const listening = voice.phase === "listening";
  return (
    <div className="flex h-11 w-[min(22rem,calc(100vw-2.5rem))] items-center gap-3">
      <button
        type="button"
        data-ask="cancel"
        onClick={() => flow.cancelVoice()}
        aria-label={t("voice.cancel")}
        title={t("voice.cancel")}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill border border-line text-ink-2 transition-colors hover:border-ink-2 hover:text-ink"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
      {/* النبضة الخضراء «يحدث الآن» حين يصغي، وخافتة أثناء التجهيز؛ النصّ في سطر الحالة فوق الكبسولة */}
      <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2">
        <span className={`h-3 w-3 shrink-0 rounded-pill bg-live ${listening ? "motion-safe:animate-pulse" : "opacity-40"}`} />
        <span className={`h-[3px] min-w-0 flex-1 rounded-pill ${listening ? "bg-ink-2" : "bg-line"}`} />
      </span>
      {listening ? (
        <button
          type="button"
          data-ask="send"
          onClick={() => flow.sendVoice()}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-pill bg-pressable px-4 text-sm font-semibold text-on-pressable transition-colors hover:bg-pressable/90"
        >
          <MicIcon className="h-4 w-4 shrink-0" />
          {t("voice.send")}
        </button>
      ) : null}
    </div>
  );
}

/** سطر حالة «اسأل» فوق الكبسولة (`role="status"`، يُرسم دائمًا ويُخفى فارغًا بـ`sr-only` فيبقى في شجرة الوصول)، وزرّ
    «اضغط لتسمع الإجابة» حين يحجب المتصفح التشغيل. ومعه نقل التركيز حين تتبدّل الأزرار مع السؤال المنطوق. */
export function AskStatus({ flow, link }: { flow: AskFlow; link: TutorLink }) {
  const t = useTranslations("Session.ask");
  const linkState = useSyncExternalStore(link.subscribe, link.state, link.state);
  const audioBlocked = useSyncExternalStore(link.subscribe, link.audioBlocked, () => false);
  const { voice, blocked } = useAskState(flow);
  const region = useRef<HTMLParagraphElement>(null);
  /* الفتح والإغلاق يبدّلان أزرار الكبسولة فيزول ما عليه التركيز: يُنقل إلى الزرّ الذي يخلفه (لا يسقط إلى `body`) */
  const was = useRef(voice.phase);
  useEffect(() => {
    const before = was.current;
    was.current = voice.phase;
    if (before === voice.phase) return;
    const bar = region.current?.closest('[data-tour="controls"]') ?? document;
    const find = (name: string) => bar.querySelector<HTMLElement>(`[data-ask="${name}"]`);
    /* التركيز على غير `body` وغير زرّ الإلغاء الذي نقلناه إليه مقصود (زرّ آخر): لا يُسحب */
    const active = document.activeElement;
    if (active && active !== document.body && active !== find("cancel")) return;
    if (voice.phase === "getting-ready") find("cancel")?.focus();
    else if (voice.phase === "listening") find("send")?.focus();
    else find("mic")?.focus();
  }, [voice.phase]);

  return (
    <>
      <p ref={region} role="status" className="min-h-0 empty:sr-only">
        {voice.phase === "getting-ready"
          ? t("voice.gettingReady")
          : voice.phase === "listening"
            ? t("voice.listening")
            : blocked
              ? t(`blocked.${blocked}`)
              : voice.phase === "failed"
              ? failureText(t, voice.failure)
              : linkState.state === "getting-ready"
                ? t("gettingReady")
                : linkState.state === "failed"
                  ? t(`failed.${linkState.failure}`)
                  : null}
      </p>
      {audioBlocked ? (
        <button
          type="button"
          onClick={() => link.unlockAudio()}
          className="min-h-11 rounded-pill border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-2"
        >
          {t("hearAnswer")}
        </button>
      ) : null}
    </>
  );
}

/** صندوق الكتابة في لوح المحادثة: الشريحة المحدّدة بالنقر على المسرح، والحقل و«أرسل»، والباقي من الإجابات الحيّة. */
export function AskComposer({
  flow,
  snapshot,
  text,
  onText,
}: {
  flow: AskFlow;
  snapshot: SessionSnapshot;
  /** المسوّدة في الشاشة لا هنا: تبقى إن أُغلق اللوح وفُتح (Escape، ×، أو انطواؤه بانتهاء النقاش) */
  text: string;
  onText: (text: string) => void;
}) {
  const t = useTranslations("Session.ask");
  const format = useFormatter();
  const setText = onText;
  /* تركيز الصندوق نيّة، لا عودة النافذة أو التبويب إلى التركيز وفيها الصندوق نفسه مركَّز: تلك لا تنادي المدرّس
     ولا تفتح نقاشًا. عودة النافذة تُعلَّم حتى تنتهي دورتها، ونقرة أو لمسة أو مفتاح على الصندوق نيّة دائمًا. */
  const regained = useRef(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onBlur = () => {
      regained.current = true;
    };
    const onFocus = () => {
      timer = setTimeout(() => {
        regained.current = false;
      }, 0);
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      clearTimeout(timer);
    };
  }, []);
  const intent = () => {
    regained.current = false;
  };
  const state = useAskState(flow);
  const { blocked } = state;
  /* العدّ من النواة (يطابق عدّ الخادم: مفتتح الحصة ثم كل `answer_started`)؛ بلا سقف أو بعد القفل لا يُعرض */
  const left = snapshot.liveAnswersLeft;
  const showLeft = left !== null && left > 0 && blocked === null;
  const chip = snapshot.chip;
  const canSend = blocked === null && (text.trim() !== "" || chip !== null);
  const chipLabel = chip ? chip.text.trim() || chip.meaning || t("chipFallback") : "";

  return (
    <form
      aria-label={t("form")}
      noValidate
      className="flex shrink-0 flex-col gap-2"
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2 hover:text-ink"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </span>
        </div>
      ) : null}
      {/* أثناء السؤال المنطوق لا كتابة: «ألغِ» و«أرسل سؤالك» في الكبسولة */}
      {isVoiceBusy(state) ? null : (
        <div className="flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("label")}</span>
            <input
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                flow.typing();
              }}
              onPointerDown={intent}
              onTouchStart={intent}
              onKeyDown={intent}
              onFocus={() => {
                if (!regained.current) flow.focus();
              }}
              disabled={blocked !== null}
              dir="auto"
              autoComplete="off"
              enterKeyHint="send"
              placeholder={blocked ? t("placeholderBlocked") : chip ? t("placeholderChip") : t("placeholder")}
              className="h-12 w-full min-w-0 rounded-pill border border-line bg-ground px-4 text-ink placeholder:text-ink-2 disabled:opacity-60"
            />
          </label>
          {/* محدّد الإطار: الكهرماني في الشريط («اسأل» أو «كمّل») */}
          <button type="submit" disabled={!canSend} className={`${SECONDARY} shrink-0 disabled:opacity-60`}>{t("send")}</button>
        </div>
      )}
      {showLeft ? (
        <p className="text-sm text-ink-2">
          {t("left", { count: left, countLabel: format.number(left, { numberingSystem: "latn" }) })}
        </p>
      ) : null}
    </form>
  );
}

export function AskTranscript({
  turns,
  lang,
  onRetry,
  announce = false,
  className,
}: {
  turns: ChatTurn[];
  lang: Lang;
  /** زرّ «أعد الإرسال» على سؤال فشل؛ بدونه لا زرّ (منطقة الإعلان) */
  onRetry?: (turn: number) => void;
  /** منطقة الإعلان الدائمة (`role="log"`، مخفية بصريًا) خارج لوح المحادثة: تبقى مرسومة طوال الحصة فيُعلَن كل سطر جديد،
      ولو انفتح اللوح أو انطوى. المحادثة الظاهرة في اللوح بلا `aria-live` فلا يُعلَن السطر مرتين. */
  announce?: boolean;
  className?: string;
}) {
  const t = useTranslations("Session.ask");
  const region = useRef<HTMLDivElement>(null);
  /* الأحدث ظاهر: المحادثة تنزل إلى آخرها مع كل ردّ */
  useEffect(() => {
    if (!announce && region.current) region.current.scrollTop = region.current.scrollHeight;
  }, [turns, announce]);
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <div
      ref={region}
      {...(announce ? { role: "log", "aria-label": t("transcript"), "aria-live": "polite" as const, className: "sr-only" } : { className: `overflow-y-auto ${className ?? ""}` })}
    >
      <ol className="flex flex-col gap-2">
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
              {turn.spoken ? (
                <span className="flex items-start gap-2">
                  <MicIcon className="mt-1 h-4 w-4 shrink-0 text-ink-2" />
                  {/* مفتاح مختلف للنصّ المسموع: عنصر جديد يُضاف إلى منطقة `role="log"` فيُعلَن (استبدال نصّ في مكانه لا يُقرأ غالبًا) */}
                  {turn.text ? (
                    <span key="heard" dir="auto" className="whitespace-pre-wrap break-words">
                      <span className="sr-only">{t("voice.heard")} </span>
                      {turn.text}
                    </span>
                  ) : (
                    <span key="pending" className="text-ink-2">{turn.state === "waiting" ? t("voice.transcribing") : t("voice.noTranscript")}</span>
                  )}
                </span>
              ) : (
                <span dir="auto" className="whitespace-pre-wrap break-words">{turn.text}</span>
              )}
            </div>
            <div className="max-w-[85%] self-end rounded-lg border border-line bg-surface px-3 py-2 text-ink">
              <span className="sr-only">{t("tutor")}: </span>
              <TutorLine turn={turn} lang={lang} dir={dir} onRetry={onRetry} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TutorLine({
  turn,
  lang,
  dir,
  onRetry,
}: {
  turn: ChatTurn;
  lang: Lang;
  dir: "rtl" | "ltr";
  onRetry?: (turn: number) => void;
}) {
  const t = useTranslations("Session.ask");
  /* أمر نفّذه المدرّس بدل أن يجيب (W7): سطر قصير بما حدث، لا إجابة منطوقة تنتظر */
  if (turn.state === "handled") return turn.control ? <ControlLine control={turn.control} lang={lang} dir={dir} /> : null;
  if (turn.state === "waiting") return <span className="text-ink-2">{t("waiting")}</span>;
  if (turn.state === "answering") return <span className="text-ink-2">{t("answering")}</span>;
  if (turn.state === "refused" && turn.refusal) {
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span>{refusalText(t, turn, turn.refusal)}</span>
        {onRetry && turn.refusal === "unavailable" && turn.retryable ? <RetryButton turn={turn.turn} onRetry={onRetry} /> : null}
      </span>
    );
  }
  if (turn.state === "failed") {
    return (
      <span className="flex flex-wrap items-center gap-3">
        <span>{t(`failed.${turn.failure ?? "unavailable"}`)}</span>
        {onRetry && turn.failure !== "closed" && turn.failure !== "signed-out" && turn.retryable ? (
          <RetryButton turn={turn.turn} onRetry={onRetry} />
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

/** سؤال منطوق رُفض بـ`unavailable`: يشير إلى المايك (لم نسمع شيئًا، أو سمعنا ولم يُجب المدرّس) لا إلى «جرّب» بلا زرّ */
function refusalText(t: AskT, turn: ChatTurn, refusal: NonNullable<ChatTurn["refusal"]>): string {
  if (turn.spoken && refusal === "unavailable") return turn.text ? t("voice.refusedHeard") : t("voice.refusedUnheard");
  return t(`refused.${refusal}`);
}

function RetryButton({ turn, onRetry }: { turn: number; onRetry: (turn: number) => void }) {
  const t = useTranslations("Session.ask");
  return (
    <button type="button" onClick={() => onRetry(turn)} className="min-h-11 rounded-pill border border-line bg-surface px-4 font-semibold text-ink hover:bg-surface-2">
      {t("retry")}
    </button>
  );
}

function ControlLine({ control, lang, dir }: { control: ControlSummary; lang: Lang; dir: "rtl" | "ltr" }) {
  const t = useTranslations("Session.ask.control");
  switch (control.action) {
    case "jump":
      /* عنوان الدرس أو الموضوع محتوى بلغة الشرح، ملفوف باتجاهها داخل جملة الواجهة */
      return control.place ? (
        <span>{t.rich("jump", { place: control.place, tag: (chunks) => <bdi lang={lang} dir={dir}>{chunks}</bdi> })}</span>
      ) : (
        <span>{t("jumpSomewhere")}</span>
      );
    case "set_pace":
      return <span>{control.unchanged ? t(`pace_same.${control.pace}`) : t(`set_pace.${control.pace}`)}</span>;
    case "unsupported":
      return <span>{t(`unsupported.${control.what}`)}</span>;
    case "repeat_topic":
    case "resume":
    case "pause":
    case "end_session":
      return <span>{t(control.action)}</span>;
  }
}
