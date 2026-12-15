import { z } from "zod";
import { browserBackend } from "@/lib/backend/browser";

/* Removes a Course from the student's courses (`DELETE /me/enrollments/:course`). There is no enroll call: opening a Session adds the Enrollment on the backend (ADR 0021).
   It throws on any failure and the page shows its error state; a sign-in that has ended (`401`) is not a failure: `onSignedOut` sends the student to sign-in with the page as the return path.
   The call has a timeout, so a request that hangs ends in the error state instead of a button pending for ever. */
export async function removeEnrollment(courseId: string, refresh: () => void, onSignedOut?: () => void) {
  /* The reply has no body (`204`) */
  const result = await browserBackend().request(`/api/v1/me/enrollments/${encodeURIComponent(courseId)}`, z.undefined(), {
    method: "DELETE",
    cache: "no-store",
    timeout: "enrollmentWrite",
  });
  if (!result.ok) {
    if (result.status === 401 && onSignedOut) {
      onSignedOut();
      return;
    }
    console.error("Removing the course failed", { status: result.status, code: result.code });
    throw new Error("Removing the course failed");
  }
  if (result.status !== 204) throw new Error("Invalid remove-course response");
  refresh();
}
