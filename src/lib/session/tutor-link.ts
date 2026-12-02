import type { DispatchOutcome } from "./tutor-dispatch";
import type { PublishTopic, RoomConnector, TutorRoom } from "./tutor-room";

/* رابط المدرّس: دورة حياة الغرفة من جهة الجهاز (ADR 0003: الوكيل يأتي بنيّة الطالب ويغادر بعد نحو 60 ثانية خاملًا).

   - `ensure()` عند تركيز صندوق الكتابة أو الإرسال: إن كان الوكيل في الغرفة فلا شيء؛ وإلا نادى المُرسِل (الخادم يضمن
     وكيلًا واحدًا جاريًا) ثم انضمّ بالرمز وانتظر وصول الوكيل. الرسائل التي تُرسل قبل وصوله تضيع، فالإرسال ينتظره.
   - غادر الوكيل (خمول) أو انقطع الاتصال: تُغلق الغرفة عندنا أيضًا فلا نبقى متصلين بلا وكيل، والنداء التالي يبدأ من جديد.
   - لا يعرف `livekit-client`: الغرفة من `RoomConnector` المحقون. */

export type LinkFailure = "closed" | "unavailable" | "signed-out" | "timeout";

export class TutorLinkError extends Error {
  constructor(readonly failure: LinkFailure) {
    super(`The tutor link failed: ${failure}`);
  }
}

export type LinkState = { state: "idle" | "getting-ready" | "ready" } | { state: "failed"; failure: LinkFailure };

export type TutorLink = {
  state(): LinkState;
  subscribe(listener: () => void): () => void;
  /** يعود حين يكون الوكيل في الغرفة، أو يُرفض بـ`TutorLinkError`. النداءات المتزامنة تشترك في محاولة واحدة. */
  ensure(): Promise<void>;
  /** رسالة للوكيل؛ يُرفض إن لم تكن غرفة. */
  publish(topic: PublishTopic, message: unknown): Promise<void>;
  onTutor(listener: (raw: unknown) => void): () => void;
  onStage(listener: (raw: unknown) => void): () => void;
  /** يكتم صوت الوكيل (انتهى النقاش) أو يعيده (نقاش جديد). */
  setSilenced(silenced: boolean): void;
  /** نهاية الحصة أو ترك الشاشة: يغلق الغرفة، وكل `ensure()` بعده يُرفض. */
  close(): void;
};

export type TutorLinkOptions = {
  dispatch: () => Promise<DispatchOutcome>;
  connect: RoomConnector;
  /** أطول انتظار لوصول الوكيل بعد الانضمام (افتراضيًا 30 ثانية). */
  agentWaitMs?: number;
};

const FAILURE: Record<Exclude<DispatchOutcome["kind"], "ok">, LinkFailure> = {
  "signed-out": "signed-out",
  closed: "closed",
  failed: "unavailable",
};

export function createTutorLink({ dispatch, connect, agentWaitMs = 30_000 }: TutorLinkOptions): TutorLink {
  let room: TutorRoom | null = null;
  /** غرفة كل محاولة لها رقم؛ أحداث غرفة قديمة بعد إغلاقها لا تُعدّ. */
  let generation = 0;
  let pending: Promise<void> | null = null;
  let closed = false;
  let silenced = false;
  let current: LinkState = { state: "idle" };
  let arrival: { resolve(): void; reject(error: TutorLinkError): void } | null = null;
  const listeners = new Set<() => void>();
  const tutorListeners = new Set<(raw: unknown) => void>();
  const stageListeners = new Set<(raw: unknown) => void>();

  const set = (next: LinkState) => {
    current = next;
    for (const listener of [...listeners]) listener();
  };

  const drop = () => {
    generation += 1;
    const old = room;
    room = null;
    old?.disconnect();
  };

  const eventsFor = (gen: number) => ({
    onTutor: (raw: unknown) => {
      if (gen === generation) for (const listener of [...tutorListeners]) listener(raw);
    },
    onStage: (raw: unknown) => {
      if (gen === generation) for (const listener of [...stageListeners]) listener(raw);
    },
    onAgentJoined: () => {
      if (gen === generation) arrival?.resolve();
    },
    onAgentLeft: () => {
      if (gen !== generation) return;
      drop();
      if (!pending && !closed) set({ state: "idle" });
    },
    onDisconnected: () => {
      if (gen !== generation) return;
      generation += 1;
      room = null;
      arrival?.reject(new TutorLinkError("unavailable"));
      if (!pending && !closed) set({ state: "idle" });
    },
  });

  const waitForAgent = () =>
    new Promise<void>((resolve, reject) => {
      if (room?.agentPresent) return resolve();
      const timer = setTimeout(() => {
        arrival = null;
        reject(new TutorLinkError("timeout"));
      }, agentWaitMs);
      arrival = {
        resolve: () => {
          clearTimeout(timer);
          arrival = null;
          resolve();
        },
        reject: (error) => {
          clearTimeout(timer);
          arrival = null;
          reject(error);
        },
      };
    });

  const join = async () => {
    set({ state: "getting-ready" });
    try {
      const outcome = await dispatch();
      if (closed) throw new TutorLinkError("closed");
      if (outcome.kind !== "ok") throw new TutorLinkError(FAILURE[outcome.kind]);
      if (!room) {
        const gen = (generation += 1);
        const joined = await connect({ serverUrl: outcome.serverUrl, token: outcome.token }, eventsFor(gen));
        if (closed || gen !== generation) {
          joined.disconnect();
          throw new TutorLinkError(closed ? "closed" : "unavailable");
        }
        room = joined;
        room.setSilenced(silenced);
      }
      room.unlockAudio();
      await waitForAgent();
      set({ state: "ready" });
    } catch (error) {
      const failure = error instanceof TutorLinkError ? error.failure : "unavailable";
      if (failure === "timeout" || failure === "unavailable") drop();
      if (!closed) set({ state: "failed", failure });
      if (!(error instanceof TutorLinkError)) console.error("Joining the tutor's room failed", error);
      throw error instanceof TutorLinkError ? error : new TutorLinkError(failure);
    }
  };

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ensure() {
      if (closed) return Promise.reject(new TutorLinkError("closed"));
      if (!pending && room?.agentPresent) {
        room.unlockAudio();
        if (current.state !== "ready") set({ state: "ready" });
        return Promise.resolve();
      }
      pending ??= join().finally(() => {
        pending = null;
      });
      return pending;
    },
    async publish(topic, message) {
      if (!room) throw new TutorLinkError("unavailable");
      await room.publish(topic, JSON.stringify(message));
    },
    onTutor(listener) {
      tutorListeners.add(listener);
      return () => tutorListeners.delete(listener);
    },
    onStage(listener) {
      stageListeners.add(listener);
      return () => stageListeners.delete(listener);
    },
    setSilenced(value) {
      silenced = value;
      room?.setSilenced(value);
    },
    close() {
      if (closed) return;
      closed = true;
      arrival?.reject(new TutorLinkError("closed"));
      drop();
      listeners.clear();
    },
  };
}
