"use client";

import { useEffect, useState } from "react";
import { createSessionTime, type SessionTime } from "@/lib/session/session-time";

/** Time of an open session: the heartbeat starts with the screen and stops when it is left, and hiding or leaving the page sends a last heartbeat with `keepalive`. */
export function useSessionTime(sessionId: string, { onSignedOut }: { onSignedOut: () => void }): SessionTime {
  const [time] = useState(() => createSessionTime({ sessionId, onSignedOut }));
  useEffect(() => {
    time.setOnSignedOut(onSignedOut);
  }, [time, onSignedOut]);

  useEffect(() => {
    time.start();
    /* `pagehide` and hiding the tab: a heartbeat only, not `end`. Reloading the page continues the same session (`POST /sessions` resumes
       the one open for the same Chapter), so it does not burn a session from the cycle; and the server closes whatever has been silent for 120 seconds. */
    const onHide = () => time.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") time.flush();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      time.release();
    };
  }, [time]);

  return time;
}
