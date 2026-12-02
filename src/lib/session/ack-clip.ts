/* الإقرار (Acknowledgement): مقطع قصير يُشغَّل فور «أرسل»، قبل أن يصل أي ردّ من الوكيل (ADR 0003). صياغته محايدة تصلح
   لسؤال ولطلب معًا. مقاطعه `voices/{voice_key}/{lang}/ack-1 … ack-n.mp3` (مواصفة الحزمة §2.3) و`ack-1` وحده مضمون،
   وعددهم لا يقوله الدرس: نتدرّج في الأرقام، وأول رقم لا مقطع له (خطأ تحميل) يحدّد العدد فنرجع إلى `ack-1` ولا نكرّره.
   عنصر صوت مستقل عن ساعة المشغّل: ساعة المشغّل مصدر واحد في كل لحظة وعليها الشرح الموقوف.

   `play()` يعد حين ينتهي المقطع أو يفشل أو يُوقَف (لا يُرفض أبدًا): صوت الوكيل يبقى مكتومًا حتى ذلك الحين فلا يتداخلان. */

export type AckPlayer = {
  /** يختار المقطع التالي ويشغّله الآن، ويعود حين ينتهي أو يفشل أو يُوقَف. بلا رابط (صوت الدرس مجهول) يعود فورًا. يُنادى داخل ضغطة الطالب. */
  play(): Promise<void>;
  stop(): void;
};

export type AckOptions = {
  /** رابط `ack-<n>` للدرس الجاري، أو null إن لم يُعرف صوته بعد */
  urlFor(n: number): string | null;
  createAudio?: () => HTMLAudioElement;
  /** سقف التدرّج حين لا يُعرف العدد */
  max?: number;
  /** أطول انتظار لنهاية مقطع لا يصدر حدث نهايته (شبكة معلّقة) */
  limitMs?: number;
};

export function createAckPlayer({ urlFor, createAudio = () => new Audio(), max = 8, limitMs = 8_000 }: AckOptions): AckPlayer {
  let audio: HTMLAudioElement | null = null;
  let known = max;
  let next = 1;
  let settle: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const done = () => {
    clearTimeout(timer);
    const resolve = settle;
    settle = null;
    resolve?.();
  };

  const start = (n: number) => {
    const url = urlFor(n);
    if (!url) return done();
    audio ??= createAudio();
    const element = audio;
    element.onended = done;
    element.onerror = () => {
      if (n > 1) {
        known = n - 1;
        next = known >= 2 ? 2 : 1;
        start(1);
      } else {
        done();
      }
    };
    element.src = url;
    element.play().catch(done);
  };

  return {
    play() {
      done();
      const finished = new Promise<void>((resolve) => {
        settle = resolve;
      });
      timer = setTimeout(done, limitMs);
      const n = next;
      next = n >= known ? 1 : n + 1;
      start(n);
      return finished;
    },
    stop() {
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
      }
      done();
    },
  };
}
