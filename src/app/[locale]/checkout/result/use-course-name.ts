"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { localize } from "@/i18n/localized";
import { browserBackend } from "@/lib/backend/browser";
import { courseSchema } from "@/lib/courses/schema";

/* The name of the Course a paid Payment opened, read in the browser once the Payment is paid. The result page never waits for it: until it arrives (or if it cannot be read) the words simply do without the name. */
export function useCourseName(courseId: string | null, fetchImpl?: typeof fetch): string | null {
  const locale = useLocale();
  const [read, setRead] = useState<{ id: string; name: { ar: string; en: string } } | null>(null);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    void browserBackend(fetchImpl)
      .request(`/api/v1/courses/${encodeURIComponent(courseId)}`, courseSchema, { cache: "no-store" })
      .then((result) => {
        if (!cancelled && result.ok) setRead({ id: courseId, name: result.data.name });
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, fetchImpl]);

  return read && read.id === courseId ? localize(read.name, locale) : null;
}
