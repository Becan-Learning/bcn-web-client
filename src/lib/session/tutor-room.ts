/* غرفة المدرّس: الدرزة بين رابط المدرّس (`tutor-link.ts`) وLiveKit. الرابط لا يعرف `livekit-client`؛ يأخذ
   `RoomConnector` ويتعامل مع `TutorRoom` فقط، فتُختبر دورة الحياة كلها بغرفة مزيّفة. المحوّل الحقيقي هنا،
   و`livekit-client` يُحمَّل عند أول نداء (لا مع الصفحة).

   العقد (architecture §6.3): غرفة واحدة `ss_<sessionId>`؛ رسائل نصية JSON على ثلاثة مواضيع: `ask` (من الجهاز)،
   `tutor` (من الوكيل)، و`stage` في الاتجاهين (عمليات الإجابة الحيّة من الوكيل، وتقرير التخطيط من الجهاز).
   صوت الوكيل مسار صوت واحد. ومايك الطالب مسار صوت واحد ينشره الجهاز مكتومًا ويفتحه بين `open` و`send` أو `cancel` فقط
   (W6، web ADR 0003). */

import { SILENT_WAV } from "@/components/session/silent-wav";
import { createOrderedDelivery } from "./ordered-delivery";

/** المواضيع التي ينشر عليها الجهاز. */
export type PublishTopic = "ask" | "stage";

/** ما تُبلغ به الغرفةُ الرابطَ. `raw` ما فُكّ من JSON وقبل التحقق من العقد. */
export type RoomEvents = {
  onTutor(raw: unknown): void;
  onStage(raw: unknown): void;
  onAgentJoined(): void;
  onAgentLeft(): void;
  /** انقطاع الاتصال بالغرفة (لا يُستدعى بعد `disconnect()` من الجهاز نفسه). */
  onDisconnected(): void;
  /** سياسة التشغيل التلقائي تحجب (أو لم تعد تحجب) صوت الوكيل */
  onAudioBlocked(blocked: boolean): void;
};

/**
 * عنصر صوت الوكيل، يُنشأ ويُفتح **داخل ضغطة الطالب** قبل أي انتظار (سفاري يشترط ذلك): مقطع صامت قصير يُبقيه
 * مفتوحًا، ثم يُلحَق به مسار الوكيل حين يصل. يعيش ما دام الرابط ولا يتبع غرفة بعينها.
 */
export function createAgentAudio(): HTMLAudioElement {
  const element = new Audio();
  element.hidden = true;
  element.src = SILENT_WAV;
  document.body.appendChild(element);
  element.play().catch(() => undefined);
  return element;
}

/** لماذا لم يُفتح المايك: الإذن مرفوض، لا جهاز (أو لا `getUserMedia` في سياق غير آمن)، أو المايك مشغول أو تعذّر فتحه. */
export type MicFailure = "denied" | "no-device" | "busy";

export class MicError extends Error {
  constructor(readonly failure: MicFailure) {
    super(`The microphone failed: ${failure}`);
  }
}

/** مسار المايك كما يراه الرابط. `setLive(false)` يكتمه (لا صوت يخرج)، و`stop()` ينهي الالتقاط فيطفأ مؤشّر المتصفح. */
export interface MicTrack {
  setLive(live: boolean): Promise<void>;
  stop(): void;
}

/** يلتقط المايك؛ يُنادى **متزامنًا داخل ضغطة الطالب** (سفاري) ويرفض بـ`MicError`. */
export type MicSource = () => Promise<MicTrack>;

export interface TutorRoom {
  /** هل الوكيل في الغرفة الآن؟ */
  readonly agentPresent: boolean;
  /** يرسل رسالة نصية (JSON) على الموضوع. */
  publish(topic: PublishTopic, json: string): Promise<void>;
  /** يفتح الصوت إن حجبته سياسة التشغيل التلقائي: يُنادى من ضغطة الطالب مباشرةً (تركيز الصندوق، الإرسال، زرّ «اضغط لتسمع»). */
  unlockAudio(): void;
  /** ينشر مسار المايك (مكتومًا) في الغرفة، ويعود حين يصير العامل مشتركًا فيه أو بعد مهلة قصيرة. */
  publishMic(mic: MicTrack): Promise<void>;
  /** يسحب المسار من الغرفة؛ آمن إن لم يُنشر أو سُحب قبلًا. */
  unpublishMic(mic: MicTrack): Promise<void>;
  /** يكتم صوت الوكيل أو يعيده (بعد «كمّل» يُكتم ما بقي من إجابة قيد النطق). */
  setSilenced(silenced: boolean): void;
  disconnect(): void;
}

export type RoomConnector = (
  join: { serverUrl: string; token: string; /** عنصر صوت الوكيل المفتوح في الضغطة، إن أُعدّ */ audio?: HTMLMediaElement },
  events: RoomEvents,
) => Promise<TutorRoom>;

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const MIC_CONSTRAINTS: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
/** أطول انتظار لاشتراك العامل في المسار المنشور: لو بدأ الكلام قبله ضاع أوله */
const MIC_SUBSCRIBE_GRACE_MS = 1500;

/** خطأ `getUserMedia` إلى سبب يفهمه الطالب */
export function micFailureOf(error: unknown): MicFailure {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") return "no-device";
  return "busy";
}

type LivekitMic = MicTrack & { native: import("livekit-client").LocalAudioTrack };

/**
 * يلتقط المايك بـ`getUserMedia` مباشرةً (نداؤه متزامن داخل الضغطة، قبل تحميل `livekit-client`) ثم يلفّه بمسار LiveKit.
 * مكتوم عند التسليم؛ و`stop()` ينهي الالتقاط فلا يبقى مؤشّر المتصفح.
 */
export const acquireLivekitMic: MicSource = () => {
  const devices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (!devices?.getUserMedia) return Promise.reject(new MicError("no-device"));
  return devices.getUserMedia({ audio: MIC_CONSTRAINTS }).then(
    async (stream) => {
      const stop = () => {
        for (const track of stream.getTracks()) track.stop();
      };
      try {
        const [media] = stream.getAudioTracks();
        if (!media) throw new MicError("no-device");
        const { LocalAudioTrack } = await import("livekit-client");
        const native = new LocalAudioTrack(media, MIC_CONSTRAINTS, true);
        const mic: LivekitMic = {
          native,
          setLive: async (live) => {
            await (live ? native.unmute() : native.mute());
          },
          stop: () => {
            native.stop();
            stop();
          },
        };
        await mic.setLive(false);
        return mic;
      } catch (error) {
        stop();
        throw error instanceof MicError ? error : new MicError("busy");
      }
    },
    (error: unknown) => {
      throw new MicError(micFailureOf(error));
    },
  );
};

/** المحوّل الحقيقي على `livekit-client`. */
export const connectLivekitRoom: RoomConnector = async ({ serverUrl, token, audio }, events) => {
  const { Room, RoomEvent, ParticipantEvent, ParticipantKind, Track } = await import("livekit-client");
  const room = new Room({ adaptiveStream: false, dynacast: false });
  /** عناصر أنشأها المحوّل بنفسه (تُزال معه)؛ والعنصر المُعدّ في الضغطة يملكه الرابط */
  const own = new Set<HTMLMediaElement>();
  const elements = () => (audio ? [audio, ...own] : [...own]);
  let silenced = false;
  let leaving = false;
  const isAgent = (participant: { kind: unknown }) => participant.kind === ParticipantKind.AGENT;

  /* رسائل الموضوعين تُسلَّم بترتيب فتح أدفاقها (ترتيب إرسال العامل) لا بترتيب انتهاء قراءتها: عملية الإجابة تُطبَّق
     عند وصولها ولا يعيد ترتيبَها أحد بعد ذلك */
  const inOrder = createOrderedDelivery();
  const listen = (topic: "tutor" | "stage", deliver: (raw: unknown) => void) =>
    room.registerTextStreamHandler(topic, (reader) => {
      inOrder(
        reader.readAll(),
        (text) => {
          const raw = parse(text);
          if (raw !== undefined) deliver(raw);
        },
        (error) => console.error(`Reading a ${topic} message failed`, error),
      );
    });
  listen("tutor", events.onTutor);
  listen("stage", events.onStage);

  room.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind !== Track.Kind.Audio) return;
    const element = audio ? track.attach(audio) : track.attach();
    element.muted = silenced;
    if (element !== audio) {
      element.hidden = true;
      document.body.appendChild(element);
      own.add(element);
    }
  });
  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    for (const element of track.detach()) {
      if (element === audio) continue;
      own.delete(element);
      element.remove();
    }
  });
  room.on(RoomEvent.AudioPlaybackStatusChanged, () => events.onAudioBlocked(!room.canPlaybackAudio));
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    if (isAgent(participant)) events.onAgentJoined();
  });
  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    if (isAgent(participant)) events.onAgentLeft();
  });
  room.on(RoomEvent.Disconnected, () => {
    for (const element of own) element.remove();
    own.clear();
    if (!leaving) events.onDisconnected();
  });

  try {
    await room.connect(serverUrl, token);
  } catch (error) {
    /* الاتصال فشل: المكتبة تغلق محرّكها لكن الغرفة تبقى بمستمعها على `devicechange` (يُزال بـ`dispose`) ولا يُنادى `disconnect` عليها. تُفكّ هنا
       فلا تتراكم غرفة لكل محاولة، ثم يصل الخطأ إلى الرابط كما كان */
    await room.disconnect().catch(() => undefined);
    await room.dispose().catch(() => undefined);
    throw error;
  }
  if (!room.canPlaybackAudio) events.onAudioBlocked(true);

  return {
    get agentPresent() {
      return [...room.remoteParticipants.values()].some(isAgent);
    },
    async publish(topic, json) {
      await room.localParticipant.sendText(json, { topic });
    },
    unlockAudio() {
      for (const element of elements()) element.play().catch(() => undefined);
      room.startAudio().then(() => events.onAudioBlocked(!room.canPlaybackAudio), () => undefined);
    },
    async publishMic(mic) {
      const { native } = mic as LivekitMic;
      const { localParticipant } = room;
      let finish = () => {};
      const subscribed = new Promise<void>((resolve) => {
        const timer = setTimeout(finish, MIC_SUBSCRIBE_GRACE_MS);
        const on = (publication: { track?: unknown }) => {
          if (publication.track === native) finish();
        };
        finish = () => {
          clearTimeout(timer);
          localParticipant.off(ParticipantEvent.LocalTrackSubscribed, on);
          resolve();
        };
        localParticipant.on(ParticipantEvent.LocalTrackSubscribed, on);
      });
      try {
        await localParticipant.publishTrack(native, { source: Track.Source.Microphone });
      } catch (error) {
        finish();
        throw error;
      }
      await subscribed;
    },
    async unpublishMic(mic) {
      const { native } = mic as LivekitMic;
      await room.localParticipant.unpublishTrack(native, false).catch(() => undefined);
    },
    setSilenced(value) {
      silenced = value;
      for (const element of elements()) element.muted = value;
    },
    disconnect() {
      leaving = true;
      void room.disconnect();
    },
  };
};
