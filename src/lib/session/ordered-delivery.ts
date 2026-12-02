/* التسليم بترتيب الفتح: كل رسالة نصية في الغرفة دفق يُقرأ بوعد، ووعود القراءة قد تُحَلّ بغير ترتيب فتح الأدفاق
   (دفق متعدّد القطع يتخلّل غيره، وقراءة تتأخّر). عمليات الإجابة الحيّة تُطبَّق عند الوصول بترتيب إرسال العامل
   (`seq` متتابعة، وعملية متأخّرة يرسمها المسرح فوق ما بعدها)، فكل رسالة تنتظر سابقتها (بترتيب وصول رأس الدفق).
   رسالة فشلت قراءتها تُتخطّى؛ وسابقة لم تكتمل خلال `maxWaitMs` لا تحجب من بعدها (فتصل متأخرة إن اكتملت). */

export type OrderedDelivery = <T>(read: Promise<T>, deliver: (value: T) => void, onError?: (error: unknown) => void) => void;

export function createOrderedDelivery(maxWaitMs = 3_000): OrderedDelivery {
  let tail: Promise<void> = Promise.resolve();
  return (read, deliver, onError) => {
    const previous = tail;
    const mine = read.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => {
        onError?.(error);
        return { ok: false as const };
      },
    );
    const turn = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, maxWaitMs);
      void previous.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
    tail = Promise.all([mine, turn]).then(([result]) => {
      if (result.ok) deliver(result.value);
    });
  };
}
