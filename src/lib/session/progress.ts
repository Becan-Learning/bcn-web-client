import type { SessionEvent } from "@becan/player";
import { z } from "zod";
import { browserBackend } from "@/lib/backend/browser";

/* What the session saves from the device: the resume point (`PUT /me/progress/:course/:chapter`) and the Pace
   (`PUT /me/pace`) — hand-off §5 and §6. The session core emits the event and this sends it; sending is in order
   so an old write never overtakes a newer one. Its failure does not stop the explanation: this is resume state, not tracking.
   Each write has a timeout (`timeouts.ts`): writes go in one chain, so a hung write with no timeout used to block everything after it until the end of the session. On timeout the
   request is cut and fails like any failure, and the chain moves on.

   **Ordering after a timeout:** the server may in fact have received the cut write and execute it after the next one. The server is "last write wins" (`upsert`) on the lesson and the topic,
   and `finished` never goes back to `false` once it is `true`; so the worst case is that an older resume point or Pace lands over a newer one, and the student resumes from a slightly earlier topic,
   not that a Chapter completion is lost. The cut write is not resent (resending it after the next one is itself an old write arriving late), and accumulated writes are not merged (every event
   is sent as it was emitted). Closing this window is entirely a server matter: an ordering condition on the write.

   Anything that is neither a resume point nor a Pace is ignored explicitly: an exhaustive `switch`, so a new event in the core breaks the build here. */

export function createProgressWriter(
  courseId: string,
  chapterNumber: number,
  fetchImpl?: typeof fetch,
) {
  let chain: Promise<unknown> = Promise.resolve();
  const backend = browserBackend(fetchImpl);
  const put = async (path: string, body: unknown) => {
    const result = await backend.request(path, z.unknown(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      /* Leaving the page does not cut the last write */
      keepalive: true,
      timeout: "progressWrite",
    });
    /* The reply's body is not read: a 2xx whose body is not JSON is still a write that was taken */
    const taken = result.ok || (result.status !== undefined && result.status >= 200 && result.status < 300);
    if (!taken) console.error("Progress write failed", { path, status: result.status, kind: result.kind });
  };
  return (event: SessionEvent) => {
    switch (event.type) {
      case "resume-point":
        chain = chain.then(() => put(`/api/v1/me/progress/${encodeURIComponent(courseId)}/${chapterNumber}`, event.resume));
        return;
      case "pace":
        chain = chain.then(() => put("/api/v1/me/pace", { pace: event.pace }));
        return;
      /* The end of the session carries the resume point that must be saved (saving is independent of closing the session).
         The same `end` call is in `session-time.ts`. */
      case "end":
        if (event.resume) {
          const resume = event.resume;
          chain = chain.then(() => put(`/api/v1/me/progress/${encodeURIComponent(courseId)}/${chapterNumber}`, resume));
        }
        return;
      /* Room messages (`ask` and `stage`) are published by the tutor link (`ask-flow.ts`), not by the server */
      case "ask":
      case "stage":
        return;
      /* «أنهِ الحصة؟» (End the session?) from the front door's `end_session` command: the confirmation UI is in W7 */
      case "confirm-end":
        return;
      default: {
        const unhandled: never = event;
        return unhandled;
      }
    }
  };
}
