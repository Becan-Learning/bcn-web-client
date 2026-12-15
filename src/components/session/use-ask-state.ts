import { useSyncExternalStore } from "react";
import type { AskFlow, AskState } from "@/lib/session/ask-flow";

const EMPTY: AskState = { turns: [], voice: { phase: "idle" }, blocked: null };
const never = () => () => {};

/** The conversation state from the frame; before the frame is created (the room contract loads first) an empty conversation */
export function useAskState(flow: AskFlow | null): AskState {
  return useSyncExternalStore(flow?.subscribe ?? never, flow?.state ?? (() => EMPTY), () => EMPTY);
}
