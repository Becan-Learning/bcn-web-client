/* الإقرار (Acknowledgement): مقطع قصير يُشغَّل فور «أرسل»، قبل أن يصل أي ردّ من الوكيل (ADR 0003). صياغته محايدة تصلح
   لسؤال ولطلب معًا. مقاطعه `voices/{voice_key}/{lang}/ack-1 … ack-n.mp3` (مواصفة الحزمة §2.3) و`ack-1` وحده مضمون،
   وعددهم لا يقوله الدرس: نتدرّج في الأرقام، وأول رقم لا مقطع له (خطأ تحميل) يحدّد العدد فنرجع إلى `ack-1` ولا نكرّره.
   عنصر صوت مستقل عن ساعة المشغّل: ساعة المشغّل مصدر واحد في كل لحظة وعليها الشرح الموقوف الذي سيُستأنف. */

export type AckPlayer = {
  /** يختار المقطع التالي ويشغّله الآن. بلا درس مفتوح أو بلا رابط لا يفعل شيئًا. يُنادى داخل ضغطة الطالب. */
  play(): void;
  stop(): void;
};

export type AckOptions = {
  /** رابط `ack-<n>` للدرس الجاري، أو null إن لم يُعرف صوته بعد */
  urlFor(n: number): string | null;
  createAudio?: () => HTMLAudioElement;
  /** سقف التدرّج حين لا يُعرف العدد */
  max?: number;
};

export function createAckPlayer({ urlFor, createAudio = () => new Audio(), max = 8 }: AckOptions): AckPlayer {
  let audio: HTMLAudioElement | null = null;
  let known = max;
  let next = 1;

  const start = (n: number) => {
    const url = urlFor(n);
    if (!url) return;
    audio ??= createAudio();
    const element = audio;
    element.onerror = () => {
      if (n > 1) {
        known = n - 1;
        next = known >= 2 ? 2 : 1;
        start(1);
      }
    };
    element.src = url;
    element.play().catch(() => undefined);
  };

  return {
    play() {
      const n = next;
      next = n >= known ? 1 : n + 1;
      start(n);
    },
    stop() {
      if (!audio) return;
      audio.onerror = null;
      audio.pause();
    },
  };
}
