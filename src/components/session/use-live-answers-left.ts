import { useFormatter, useTranslations } from "next-intl";
import type { SessionSnapshot } from "@becan/player";

/** «باقي لك N إجابات حيّة» (You have N live answers left) in the chat panel's header. The count comes from the core (it matches the server's count: the session's opening, then every `answer_started`); with no cap or
    after the lock, nothing */
export function useLiveAnswersLeft(snapshot: SessionSnapshot | null, blocked: boolean): string | null {
  const t = useTranslations("Session.ask");
  const format = useFormatter();
  const left = snapshot?.liveAnswersLeft ?? null;
  if (left === null || left <= 0 || blocked) return null;
  return t("left", { count: left, countLabel: format.number(left, { numberingSystem: "latn" }) });
}
