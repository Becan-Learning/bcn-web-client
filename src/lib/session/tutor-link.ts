import type { DispatchOutcome } from "./tutor-dispatch";
import { MicError, type MicSource, type MicTrack, type PublishTopic, type RoomConnector, type TutorRoom } from "./tutor-room";

/* رابط المدرّس: دورة حياة الغرفة من جهة الجهاز (ADR 0003: الوكيل يأتي بنيّة الطالب ويغادر بعد نحو 60 ثانية خاملًا).

   - `ensure()` عند تركيز صندوق الكتابة أو الإرسال: إن كان الوكيل في الغرفة فلا شيء؛ وإلا نادى المُرسِل (الخادم يضمن
     وكيلًا واحدًا جاريًا) ثم انضمّ بالرمز وانتظر وصول الوكيل. الرسائل التي تُرسل قبل وصوله تضيع، فالإرسال ينتظره.
   - غادر الوكيل (خمول) أو انقطع الاتصال: تُغلق الغرفة عندنا أيضًا فلا نبقى متصلين بلا وكيل، والنداء التالي يبدأ من جديد.
   - المايك (W6): `prepareMic()` يلتقطه (الإذن) وينادي المدرّس معًا ثم ينشر المسار **مكتومًا**؛ `setMicLive()` يفتحه ويكتمه؛
     `releaseMic()` يسحبه ويوقف الالتقاط. لا يبقى التقاط خارج السؤال المنطوق: سقوط الغرفة يوقفه ويُبلَّغ به `onMicLost`.
   - لا يعرف `livekit-client`: الغرفة من `RoomConnector` المحقون والمايك من `MicSource` المحقون. */

export type LinkFailure = "closed" | "unavailable" | "signed-out" | "timeout";

export class TutorLinkError extends Error {
  constructor(readonly failure: LinkFailure) {
    super(`The tutor link failed: ${failure}`);
  }
}

export type LinkState = { state: "idle" | "getting-ready" | "ready" } | { state: "failed"; failure: LinkFailure };

/** المايك المنشور الآن، يُعرَّف به عند السحب: سحب مايك سؤال قديم لا يمسّ مايك سؤال أحدث */
export type MicHandle = object;

export type TutorLink = {
  state(): LinkState;
  subscribe(listener: () => void): () => void;
  /** سياسة التشغيل التلقائي تحجب صوت الوكيل الآن: تُعرض «اضغط لتسمع» وزرّها يستدعي `unlockAudio()` */
  audioBlocked(): boolean;
  /** يفتح صوت الوكيل؛ يُنادى داخل ضغطة الطالب مباشرةً */
  unlockAudio(): void;
  /** يعود حين يكون الوكيل في الغرفة، أو يُرفض بـ`TutorLinkError`. النداءات المتزامنة تشترك في محاولة واحدة. */
  ensure(): Promise<void>;
  /** رسالة للوكيل؛ يُرفض إن لم تكن غرفة. */
  publish(topic: PublishTopic, message: unknown): Promise<void>;
  onTutor(listener: (raw: unknown) => void): () => void;
  onStage(listener: (raw: unknown) => void): () => void;
  /** يكتم صوت الوكيل (انتهى النقاش) أو يعيده (نقاش جديد). */
  setSilenced(silenced: boolean): void;
  /**
   * يلتقط المايك وينادي المدرّس (`ensure()`) معًا، ثم ينشر المسار مكتومًا. يعود `true` حين يصير جاهزًا و`false` إن
   * سُحب في الأثناء (`releaseMic()` أو سقطت الغرفة)؛ ويُرفض بـ`MicError` (الإذن، لا جهاز، مشغول) أو `TutorLinkError`.
   * يُنادى داخل ضغطة الطالب: كل ما يخصّ الإذن والصوت يبدأ متزامنًا.
   */
  prepareMic(): Promise<boolean>;
  /** يفتح المايك (يُسمع) أو يكتمه. لا أثر بلا مسار. */
  setMicLive(live: boolean): Promise<void>;
  /** المايك المنشور الآن (أو null)، ليُسحب هو بعينه لاحقًا. */
  micHandle(): MicHandle | null;
  /**
   * يسحب المسار من الغرفة ويوقف الالتقاط (يُطفأ مؤشّر المتصفح)، وينهي أي `prepareMic()` جارٍ، وما التُقط ولم يُنشر بعد.
   * آمن في أي وقت. مع `handle`: لا يسحب إلا ذلك المايك، فإن حلّ محلّه مايك آخر فلا أثر.
   */
  releaseMic(handle?: MicHandle): void;
  /** سقطت الغرفة والمسار منشور (غادر الوكيل أو انقطع الاتصال أو انتهت الحصة): أُوقف الالتقاط. */
  onMicLost(listener: () => void): () => void;
  /** نهاية الحصة أو ترك الشاشة: يغلق الغرفة، وكل `ensure()` بعده يُرفض. */
  close(): void;
};

export type TutorLinkOptions = {
  dispatch: () => Promise<DispatchOutcome>;
  connect: RoomConnector;
  /** أطول انتظار لوصول الوكيل بعد الانضمام (افتراضيًا 30 ثانية). */
  agentWaitMs?: number;
  /**
   * يُعدّ عنصر صوت الوكيل ويفتحه: يُنادى **متزامنًا داخل ضغطة الطالب** عند أول `ensure()` قبل أي انتظار (سفاري)،
   * ويُمرَّر إلى المحوّل لإلحاق المسار به. يملكه الرابط ويفرغه عند `close()`.
   */
  prepareAudio?: () => HTMLMediaElement;
  /** يلتقط المايك للسؤال المنطوق؛ بدونه لا مايك (`prepareMic()` يرفض `no-device`). */
  acquireMic?: MicSource;
};

const FAILURE: Record<Exclude<DispatchOutcome["kind"], "ok">, LinkFailure> = {
  "signed-out": "signed-out",
  closed: "closed",
  failed: "unavailable",
};

export function createTutorLink({ dispatch, connect, agentWaitMs = 30_000, prepareAudio, acquireMic }: TutorLinkOptions): TutorLink {
  let room: TutorRoom | null = null;
  /** غرفة كل محاولة لها رقم؛ أحداث غرفة قديمة بعد إغلاقها لا تُعدّ. */
  let generation = 0;
  let pending: Promise<void> | null = null;
  let closed = false;
  let silenced = false;
  let current: LinkState = { state: "idle" };
  let audio: HTMLMediaElement | null = null;
  let blocked = false;
  let arrival: { resolve(): void; reject(error: TutorLinkError): void } | null = null;
  const listeners = new Set<() => void>();
  const micListeners = new Set<() => void>();
  /** المايك المنشور الآن، وغرفته. `micGen` يتغيّر مع كل سحب فيُبطل `prepareMic()` الجاري. */
  let mic: { track: MicTrack; room: TutorRoom } | null = null;
  /** ما التُقط ولم يُنشر بعد (ينتظر وصول المدرّس): يُسجَّل لحظة وصوله كي يوقفه السحب فورًا */
  let capturing: MicTrack | null = null;
  let micGen = 0;
  const tutorListeners = new Set<(raw: unknown) => void>();
  const stageListeners = new Set<(raw: unknown) => void>();

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  const set = (next: LinkState) => {
    current = next;
    notify();
  };
  const setBlocked = (value: boolean) => {
    if (blocked === value) return;
    blocked = value;
    notify();
  };

  /** يسحب المايك ويوقف الالتقاط؛ `lost`: الغرفة هي التي سقطت لا الطالب فيُبلَّغ المستمعون */
  const endMic = (lost: boolean) => {
    micGen += 1;
    capturing?.stop();
    capturing = null;
    const held = mic;
    mic = null;
    if (!held) return;
    held.track.stop();
    void held.room.unpublishMic(held.track).catch(() => undefined);
    if (lost) for (const listener of [...micListeners]) listener();
  };

  const drop = () => {
    generation += 1;
    endMic(true);
    const old = room;
    room = null;
    old?.disconnect();
    setBlocked(false);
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
    onAudioBlocked: (value: boolean) => {
      if (gen === generation) setBlocked(value);
    },
    onDisconnected: () => {
      if (gen !== generation) return;
      generation += 1;
      endMic(true);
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
        const joined = await connect({ serverUrl: outcome.serverUrl, token: outcome.token, ...(audio ? { audio } : {}) }, eventsFor(gen));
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

  const ensure = () => {
    if (closed) return Promise.reject(new TutorLinkError("closed"));
    /* كل ما يخصّ الصوت يجري هنا متزامنًا، قبل أي انتظار: نحن داخل ضغطة الطالب */
    audio ??= prepareAudio?.() ?? null;
    room?.unlockAudio();
    if (!pending && room?.agentPresent) {
      if (current.state !== "ready") set({ state: "ready" });
      return Promise.resolve();
    }
    pending ??= join().finally(() => {
      pending = null;
    });
    return pending;
  };

  const prepareMic = async (): Promise<boolean> => {
    endMic(false);
    const gen = micGen;
    /* الالتقاط والنداء يبدآن معًا داخل الضغطة (نافذة الإذن تُخفي انتظار المدرّس وبالعكس) */
    const acquiring = (acquireMic ? acquireMic() : Promise.reject(new MicError("no-device"))).then((got) => {
      /* سُحب قبل أن يصل الالتقاط: يُوقف هنا؛ وإلا يُسجَّل فيوقفه السحب القادم فورًا لا بعد وصول المدرّس */
      if (gen === micGen) capturing = got;
      else got.stop();
      return got;
    });
    const joined = ensure();
    let track: MicTrack;
    try {
      [track] = await Promise.all([acquiring, joined]);
    } catch (error) {
      /* أيّهما فشل أولًا يُقال فورًا (والآخر لا ينتظره الطالب)؛ ما التُقط بعد ذلك يُوقف */
      acquiring.then((late) => {
        late.stop();
        if (capturing === late) capturing = null;
      }, () => undefined);
      throw error instanceof MicError || error instanceof TutorLinkError ? error : new MicError("busy");
    }
    if (gen !== micGen) {
      track.stop();
      return false;
    }
    const target = room;
    if (!target) {
      track.stop();
      throw new TutorLinkError("unavailable");
    }
    if (capturing === track) capturing = null;
    mic = { track, room: target };
    try {
      await track.setLive(false);
      await target.publishMic(track);
    } catch (error) {
      const mine = gen === micGen;
      if (mine) endMic(false);
      else void target.unpublishMic(track).catch(() => undefined);
      if (!mine) return false;
      console.error("Publishing the microphone failed", error);
      throw new TutorLinkError("unavailable");
    }
    if (gen !== micGen) {
      /* سُحب أثناء النشر: ما نُشر يُسحب */
      void target.unpublishMic(track).catch(() => undefined);
      return false;
    }
    return true;
  };

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    audioBlocked: () => blocked,
    unlockAudio() {
      room?.unlockAudio();
    },
    ensure,
    prepareMic,
    async setMicLive(live) {
      await mic?.track.setLive(live);
    },
    micHandle: () => mic,
    releaseMic(handle) {
      if (handle !== undefined && handle !== mic) return;
      endMic(false);
    },
    onMicLost(listener) {
      micListeners.add(listener);
      return () => micListeners.delete(listener);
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
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.srcObject = null;
        audio.remove();
        audio = null;
      }
      listeners.clear();
      micListeners.clear();
    },
  };
}
