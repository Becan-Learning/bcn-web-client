/* Delivery in opening order: each text message in the room is a stream read through a promise, and the read promises may resolve out of the order the streams opened
   (a multi-chunk stream interleaved with another, a read that is delayed). Live-answer operations are applied on arrival in the worker's send order
   (consecutive `seq`, and a late operation is drawn by the stage over what follows it), so each message waits for its predecessor (in stream-header arrival order).
   A message whose read failed is skipped; a predecessor that has not completed within `maxWaitMs` does not block those after it (it arrives late if it completes). */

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
