import type { AskMessage, LayoutReport, StageOp, TutorMessage } from "@becan/stage";

/* Room contract (architecture §6.3): one schema in bcn-stage that the device and the worker both read. Every message leaving the device is validated against it
   before publishing, and every message arriving from the agent is validated against it before it reaches the core; whatever does not match is thrown and logged, so the session
   does not break on one corrupt message. The `@becan/stage/schema` entry is a separate small module (the stage itself is loaded when the session opens). */

export type RoomContract = {
  /** An `AskMessage` from the device to the worker; throws if it violates the contract. */
  ask(message: unknown): AskMessage;
  /** A layout report for the `stage` topic from the device to the worker; throws if it violates the contract. */
  layout(message: unknown): LayoutReport;
  /** A `tutor` message from the agent, or `null` if it violates the contract. */
  tutor(raw: unknown): TutorMessage | null;
  /** A `stage` message from the agent, or `null` if it violates the contract. */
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
