/* أول جملة من إجابة المدرّس لسطر اللوح: القطع عند أول نهاية جملة (`.` `!` `?` `؟` `؛`) يليها فراغ أو نهاية النصّ، أو عند أول سطر
   جديد. «3.5» لا تُقطع لأن بعد النقطة رقمًا لا فراغًا. بلا نهاية يعود النصّ كله مشذَّبًا. */
const END = /^[\s\S]*?(?:[.!?؟؛](?=\s|$)|(?=\n))/;

export function firstSentence(text: string): string {
  const trimmed = text.trim();
  return (END.exec(trimmed)?.[0] ?? trimmed).trim();
}
