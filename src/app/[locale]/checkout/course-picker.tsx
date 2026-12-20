"use client";

import { useId, useTransition } from "react";
import { useTranslations } from "next-intl";
import { FieldLabel, SelectField } from "@/components/becan/kit";
import { useRouter } from "@/i18n/navigation";
import type { CouponRequest } from "@/lib/checkout/coupon";
import { checkoutHref } from "@/lib/plans/course-param";

/* The Course choice of Single course. Choosing one reloads the page's own URL with `course=<id>`: the quote (the price, the publishable key) is read on the server for exactly that Course, and the form below
   is built from it. The discount code in the URL goes along (`coupon`). A student who changes the Course therefore never pays against another Course's quote. */

export type CourseOption = { id: string; name: string; code: string; institution: string };

export function CoursePicker({ planId, courses, courseId, coupon = {} }: { planId: string; courses: CourseOption[]; courseId: string | null; coupon?: CouponRequest }) {
  const t = useTranslations("Checkout");
  const uid = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (courses.length === 0) return <p className="rounded-xl bg-tint-amber p-5 leading-base text-ink-2">{t("noCourses")}</p>;

  return (
    <div aria-busy={pending}>
      <FieldLabel htmlFor={`${uid}-course`} hint={t("courseHint")}>{t("courseLabel")}</FieldLabel>
      <SelectField
        id={`${uid}-course`}
        name="course"
        required
        value={courseId ?? ""}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value;
          if (next) startTransition(() => router.replace(checkoutHref(planId, next, coupon), { scroll: false }));
        }}
      >
        <option value="">{t("coursePlaceholder")}</option>
        {courses.map((option) => (
          <option key={option.id} value={option.id}>{`${option.name} · ${option.institution}`}</option>
        ))}
      </SelectField>
    </div>
  );
}
