/* غرفة المدرّس: الدرزة بين رابط المدرّس (`tutor-link.ts`) وLiveKit. الرابط لا يعرف `livekit-client`؛ يأخذ
   `RoomConnector` ويتعامل مع `TutorRoom` فقط، فتُختبر دورة الحياة كلها بغرفة مزيّفة. المحوّل الحقيقي هنا،
   و`livekit-client` يُحمَّل عند أول نداء (لا مع الصفحة).

   العقد (architecture §6.3): غرفة واحدة `ss_<sessionId>`؛ رسائل نصية JSON على ثلاثة مواضيع: `ask` (من الجهاز)،
   `tutor` (من الوكيل)، و`stage` في الاتجاهين (عمليات الإجابة الحيّة من الوكيل، وتقرير التخطيط من الجهاز).
   صوت الوكيل مسار صوت واحد. */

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
};

export interface TutorRoom {
  /** هل الوكيل في الغرفة الآن؟ */
  readonly agentPresent: boolean;
  /** يرسل رسالة نصية (JSON) على الموضوع. */
  publish(topic: PublishTopic, json: string): Promise<void>;
  /** يفتح الصوت إن حجبته سياسة التشغيل التلقائي: يُنادى من ضغطة الطالب (تركيز الصندوق، الإرسال). */
  unlockAudio(): void;
  /** يكتم صوت الوكيل أو يعيده (بعد «كمّل» يُكتم ما بقي من إجابة قيد النطق). */
  setSilenced(silenced: boolean): void;
  disconnect(): void;
}

export type RoomConnector = (join: { serverUrl: string; token: string }, events: RoomEvents) => Promise<TutorRoom>;

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** المحوّل الحقيقي على `livekit-client`. */
export const connectLivekitRoom: RoomConnector = async ({ serverUrl, token }, events) => {
  const { Room, RoomEvent, ParticipantKind, Track } = await import("livekit-client");
  const room = new Room({ adaptiveStream: false, dynacast: false });
  const elements = new Set<HTMLMediaElement>();
  let silenced = false;
  let leaving = false;
  const isAgent = (participant: { kind: unknown }) => participant.kind === ParticipantKind.AGENT;

  const listen = (topic: "tutor" | "stage", deliver: (raw: unknown) => void) =>
    room.registerTextStreamHandler(topic, (reader) => {
      reader.readAll().then(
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
    const element = track.attach();
    element.muted = silenced;
    element.hidden = true;
    document.body.appendChild(element);
    elements.add(element);
  });
  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    for (const element of track.detach()) {
      elements.delete(element);
      element.remove();
    }
  });
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    if (isAgent(participant)) events.onAgentJoined();
  });
  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    if (isAgent(participant)) events.onAgentLeft();
  });
  room.on(RoomEvent.Disconnected, () => {
    for (const element of elements) element.remove();
    elements.clear();
    if (!leaving) events.onDisconnected();
  });

  await room.connect(serverUrl, token);

  return {
    get agentPresent() {
      return [...room.remoteParticipants.values()].some(isAgent);
    },
    async publish(topic, json) {
      await room.localParticipant.sendText(json, { topic });
    },
    unlockAudio() {
      room.startAudio().catch(() => undefined);
    },
    setSilenced(value) {
      silenced = value;
      for (const element of elements) element.muted = value;
    },
    disconnect() {
      leaving = true;
      void room.disconnect();
    },
  };
};
