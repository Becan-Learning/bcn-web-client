import type { AskMessage, LayoutReport, StageOp, TutorMessage } from "@becan/stage";

/* عقد الغرفة (architecture §6.3): مخطّط واحد في bcn-stage يقرؤه الجهاز والعامل. كل رسالة تخرج من الجهاز تُتحقَّق منه
   قبل النشر، وكل رسالة تصل من الوكيل تُتحقَّق منه قبل أن تبلغ النواة؛ ما لا يطابقه يُرمى ويُسجَّل، فلا تتعطّل الحصة
   برسالة تالفة. مدخل `@becan/stage/schema` وحدة منفصلة صغيرة (المسرح نفسه يُحمَّل عند فتح الحصة). */

export type RoomContract = {
  /** `AskMessage` من الجهاز إلى العامل؛ يرمي إن خالف العقد. */
  ask(message: unknown): AskMessage;
  /** تقرير التخطيط للموضوع `stage` من الجهاز إلى العامل؛ يرمي إن خالف العقد. */
  layout(message: unknown): LayoutReport;
  /** رسالة `tutor` من الوكيل، أو `null` إن خالفت العقد. */
  tutor(raw: unknown): TutorMessage | null;
  /** رسالة `stage` من الوكيل، أو `null` إن خالفت العقد. */
  stage(raw: unknown): StageOp | null;
};

export async function loadRoomContract(): Promise<RoomContract> {
  const schema = await import("@becan/stage/schema");
  const lenient = <T>(parser: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, topic: string) =>
    (raw: unknown): T | null => {
      const result = parser.safeParse(raw);
      if (result.success) return result.data;
      console.error(`Dropped a ${topic} message that breaks the room contract`);
      return null;
    };
  return {
    ask: (message) => schema.AskMessage.parse(message),
    layout: (message) => schema.LayoutReport.parse(message),
    tutor: lenient<TutorMessage>(schema.TutorMessage, "tutor"),
    stage: lenient<StageOp>(schema.StageOp, "stage"),
  };
}
