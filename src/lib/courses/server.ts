import "server-only";

import { headers } from "next/headers";
import { studentHeaders } from "@/lib/auth/forwarded-headers";
import { readBackend } from "@/lib/backend/read-backend";
import { courseSchema, coursesSchema, enrollmentsSchema } from "@/lib/courses/schema";

export function getCourses() {
  return readBackend("/courses", coursesSchema, { next: { revalidate: 300 } });
}

export function getCourse(id: string) {
  return readBackend(`/courses/${encodeURIComponent(id)}`, courseSchema, { next: { revalidate: 300 } });
}

export async function getEnrollments() {
  /* Read the request outside the network-error catch so the dynamic-rendering signals stay intact. */
  const forwarded = studentHeaders(await headers());
  return readBackend("/me/enrollments", enrollmentsSchema, { headers: forwarded, cache: "no-store" });
}
