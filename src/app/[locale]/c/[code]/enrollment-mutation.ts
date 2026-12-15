import { z } from "zod";
import { browserBackend } from "@/lib/backend/browser";
import type { BackendFailure } from "@/lib/backend/client";
import { enrollmentSchema } from "@/lib/courses/schema";

/* Enrolls (`PUT`) or un-enrolls (`DELETE`) the student in a course. It throws on any failure and the page shows its error state; two answers are not failures:
   the last slot taken meanwhile (the page is re-read), and a sign-in that has ended (`401`: `onSignedOut` sends the student to sign-in with the page as the return path).
   Both calls have a timeout, so a request that hangs ends in the error state instead of a button pending for ever. */
export async function mutateEnrollment(courseId: string, method: "PUT" | "DELETE", refresh: () => void, onSignedOut?: () => void) {
  const backend = browserBackend();
  const path = `/api/v1/me/enrollments/${encodeURIComponent(courseId)}`;
  const init = { method, cache: "no-store", timeout: "enrollmentWrite" } as const;

  const failed = (failure: BackendFailure) => {
    if (failure.status === 401 && onSignedOut) {
      onSignedOut();
      return;
    }
    /* The last course may be taken after the page was read; re-read the limits and enrollments. */
    if (method === "PUT" && failure.status === 409 && failure.code === "ENROLLMENT_LIMIT_REACHED") {
      refresh();
      return;
    }
    console.error("Enrollment request failed", { status: failure.status, code: failure.code });
    throw new Error("Enrollment request failed");
  };

  if (method === "PUT") {
    const result = await backend.request(path, enrollmentSchema, init);
    if (!result.ok) return failed(result);
    if (result.status !== 200 && result.status !== 201) throw new Error("Invalid enroll response");
    if (result.data.course.id !== courseId) throw new Error("Invalid enrollment course");
  } else {
    /* The un-enroll reply has no body (`204`) */
    const result = await backend.request(path, z.undefined(), init);
    if (!result.ok) return failed(result);
    if (result.status !== 204) throw new Error("Invalid un-enroll response");
  }
  refresh();
}
