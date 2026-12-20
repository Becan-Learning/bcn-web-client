// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../../messages/ar.json";
import en from "../../../../../messages/en.json";
import type { ConfirmOutcome } from "@/lib/checkout/client";
import type { CheckoutPayment } from "@/lib/checkout/schema";

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), course: vi.fn(), account: null as { name: string } | null }));
vi.mock("@/lib/checkout/client", () => ({ confirmPayment: mocks.confirm }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock("@/components/becan/kit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/becan/kit")>()),
  PrimaryButton: ({ href, children }: { href: string; children: ReactNode }) => <a href={href} data-primary>{children}</a>,
}));
vi.mock("@/lib/auth/client", () => ({ useAccount: () => ({ account: mocks.account, isPending: false }) }));
vi.mock("@/lib/backend/browser", () => ({ browserBackend: () => ({ request: mocks.course }) }));
import { ResultView } from "./result-view";
import { FAST_POLL_MS, FAST_WINDOW_MS, GIVE_UP_MS, SLOW_POLL_MS } from "./use-payment-watch";

const ID = "6f1c2b0e-3a4d-4c55-9a8e-0b1c2d3e4f50";
const payment = (over: Partial<CheckoutPayment> = {}): CheckoutPayment => ({
  id: ID, state: "pending", kind: "purchase", planId: "single-course", courseId: "cs101", fromPlanId: null, fromCourseId: null, totalHalalas: 7900, refundedHalalas: 0, currency: "SAR",
  failureReason: null, reviewReason: null, createdAt: "2026-12-20T10:00:00.000Z", paidAt: null, refundedAt: null, ...over,
});
const answer = (over: Partial<CheckoutPayment> = {}): ConfirmOutcome => ({ kind: "payment", payment: payment(over) });
const r = (locale: "ar" | "en") => (locale === "ar" ? ar : en).Checkout.result;

async function show(paymentId: string | null = ID, locale: "ar" | "en" = "en") {
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <ResultView paymentId={paymentId} />
    </NextIntlClientProvider>,
  );
  await act(async () => {});
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const heading = (name: string) => screen.queryByRole("heading", { name });

/** The page's `h1` of a paid state: the message's own words without its `<word>` mark. */
type PaidKey = "single" | "all" | "upgrade";
const norm = (text: string) => text.replace(/\s+/g, " ").trim();
const paidHeading = (key: PaidKey, locale: "ar" | "en" = "en") => {
  const words = norm(r(locale).paid[key].title.replace(/<\/?word>/g, ""));
  return screen.queryAllByRole("heading", { level: 1 }).find((h) => norm(h.textContent ?? "") === words) ?? null;
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.confirm.mockReset();
  mocks.course.mockReset();
  mocks.course.mockResolvedValue({ ok: false, kind: "network" });
  mocks.account = null;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("paid", () => {
  const paid = (over: Partial<CheckoutPayment> = {}) => answer({ state: "paid", paidAt: "2026-12-20T10:01:00.000Z", ...over });
  const course = { ok: true, data: { id: "cs101", code: "CS 101", name: { ar: "مقدمة في علوم الحاسب", en: "Intro to CS" }, institution: { id: "ksu", name: { ar: "جامعة", en: "University" } }, icon: "cube", tone: "lilac", chapterCount: 1, publishedChapterCount: 1, chapters: [] } };
  const primary = () => screen.getAllByRole("link").filter((link) => link.hasAttribute("data-primary"));

  it.each(["ar", "en"] as const)("congratulates the student in the page's own h1 and says the Course is theirs, with one button to the Course, in %s", async (locale) => {
    mocks.confirm.mockResolvedValue(paid());
    await show(ID, locale);
    expect(paidHeading("single", locale)).toBeTruthy();
    expect(screen.getByText(r(locale).paid.single.bodyPlain)).toBeTruthy();
    expect(primary()).toHaveLength(1);
    expect(primary()[0].getAttribute("href")).toBe("/c/cs101");
    expect(primary()[0].textContent).toBe(r(locale).paid.single.action);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("marks the word with the headline's highlight", async () => {
    mocks.confirm.mockResolvedValue(paid());
    await show();
    expect(paidHeading("single")!.querySelector("svg")).toBeTruthy();
  });

  it.each(["ar", "en"] as const)("names the Course once it is read, and does without the name until then, in %s", async (locale) => {
    let resolve!: (value: unknown) => void;
    mocks.course.mockReturnValue(new Promise((done) => { resolve = done; }));
    mocks.confirm.mockResolvedValue(paid());
    await show(ID, locale);
    expect(mocks.course).toHaveBeenCalledWith("/api/v1/courses/cs101", expect.anything(), expect.anything());
    expect(screen.getByText(r(locale).paid.single.bodyPlain)).toBeTruthy();
    expect(primary()).toHaveLength(1);
    await act(async () => { resolve(course); });
    const name = locale === "ar" ? "مقدمة في علوم الحاسب" : "Intro to CS";
    expect(screen.getByText(r(locale).paid.single.body.replace("{course}", name))).toBeTruthy();
    expect(screen.getAllByText(name).length).toBeGreaterThan(0);
  });

  it("never blocks on the Course name: a failed read leaves the words without it", async () => {
    mocks.course.mockResolvedValue({ ok: false, kind: "http", status: 404 });
    mocks.confirm.mockResolvedValue(paid());
    await show();
    expect(screen.getByText(en.Checkout.result.paid.single.bodyPlain)).toBeTruthy();
    expect(primary()[0].getAttribute("href")).toBe("/c/cs101");
  });

  it("greets the student by first name when the account is known, and plainly when it is not", async () => {
    mocks.account = { name: "Sara Alotaibi" };
    mocks.confirm.mockResolvedValue(paid());
    await show();
    expect(screen.getByText(en.Checkout.result.paid.greeting.replace("{name}", "Sara"))).toBeTruthy();
    cleanup();
    mocks.account = null;
    await show();
    expect(screen.getByText(en.Checkout.result.paid.greetingPlain)).toBeTruthy();
  });

  it.each(["ar", "en"] as const)("shows a small receipt: the plan, the Course, the amount, until the end of finals, the confirmation and the reference, in %s", async (locale) => {
    mocks.course.mockResolvedValue(course);
    mocks.confirm.mockResolvedValue(paid());
    await show(ID, locale);
    const receipt = screen.getByRole("region", { name: r(locale).paid.receipt.title });
    const text = receipt.textContent!;
    const m = r(locale).paid.receipt;
    expect(text).toContain(m.plans.oneCourse);
    expect(text).toContain(locale === "ar" ? "مقدمة في علوم الحاسب" : "Intro to CS");
    expect(text).toContain(m.money.replace("{amount}", "79"));
    expect(text).toContain(m.untilValue);
    expect(text).toContain(m.confirmationValue);
    expect(text).toContain(ID);
  });

  it.each(["ar", "en"] as const)("says an Upgrade opened every course and that the questions carry over, with one button home, in %s", async (locale) => {
    mocks.confirm.mockResolvedValue(paid({ kind: "upgrade", planId: "all-courses", courseId: null, fromPlanId: "single-course", fromCourseId: "cs101", totalHalalas: 7000 }));
    await show(ID, locale);
    expect(paidHeading("upgrade", locale)).toBeTruthy();
    expect(paidHeading("single", locale)).toBeNull();
    expect(screen.getByText(r(locale).paid.upgrade.body)).toBeTruthy();
    expect(primary()).toHaveLength(1);
    expect(primary()[0].getAttribute("href")).toBe("/home");
    expect(primary()[0].textContent).toBe(r(locale).paid.upgrade.action);
    expect(screen.getByRole("region", { name: r(locale).paid.receipt.title }).textContent).toContain(r(locale).paid.receipt.money.replace("{amount}", "70"));
    expect(mocks.course).not.toHaveBeenCalled();
  });

  it.each(["ar", "en"] as const)("says every course is open for All courses, with one button home, in %s", async (locale) => {
    mocks.confirm.mockResolvedValue(paid({ planId: "all-courses", courseId: null, totalHalalas: 9900 }));
    await show(ID, locale);
    expect(paidHeading("all", locale)).toBeTruthy();
    expect(screen.getByText(r(locale).paid.all.body)).toBeTruthy();
    expect(primary()[0].getAttribute("href")).toBe("/home");
    expect(mocks.course).not.toHaveBeenCalled();
  });

  it("leads quietly to the student's Plan page in settings, as a link that is not amber", async () => {
    mocks.confirm.mockResolvedValue(paid());
    await show();
    const link = screen.getByRole("link", { name: en.Checkout.result.paid.planPage });
    expect(link.getAttribute("href")).toBe("/settings/subscription");
    expect(link.hasAttribute("data-primary")).toBe(false);
  });

  it("throws confetti that covers nothing and takes no click", async () => {
    mocks.confirm.mockResolvedValue(paid());
    await show();
    const confetti = screen.getByTestId("confetti");
    expect(confetti.getAttribute("aria-hidden")).toBe("true");
    expect(confetti.className).toContain("pointer-events-none");
    expect(confetti.className).toContain("absolute");
  });

  it("stops asking once it is paid", async () => {
    mocks.confirm.mockResolvedValue(paid());
    await show();
    await tick(60_000);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("sends a failed Upgrade back to the Upgrade's payment page", async () => {
    mocks.confirm.mockResolvedValue(answer({ state: "failed", kind: "upgrade", planId: "all-courses", courseId: null, fromPlanId: "single-course", fromCourseId: "cs101", failureReason: "intent_expired" }));
    await show();
    expect(screen.getByRole("link", { name: en.Checkout.result.failed.back }).getAttribute("href")).toBe("/checkout?plan=all-courses");
  });
});

describe("pending", () => {
  it.each(["ar", "en"] as const)("says it is still being confirmed and never asks the student to pay again, in %s", async (locale) => {
    mocks.confirm.mockResolvedValue(answer());
    await show(ID, locale);
    expect(heading(r(locale).pending.title)).toBeTruthy();
    expect(screen.getByText(r(locale).pending.body)).toBeTruthy();
    expect(screen.queryByRole("link", { name: (locale === "ar" ? ar : en).Checkout.result.failed.back })).toBeNull();
    expect(screen.getByText(ID)).toBeTruthy();
  });

  it("asks again by itself, quickly at first, and then settles into the paid state", async () => {
    mocks.confirm.mockResolvedValueOnce(answer()).mockResolvedValueOnce(answer()).mockResolvedValue(answer({ state: "paid" }));
    await show();
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    await tick(FAST_POLL_MS);
    expect(mocks.confirm).toHaveBeenCalledTimes(2);
    expect(paidHeading("single")).toBeNull();
    await tick(FAST_POLL_MS);
    expect(mocks.confirm).toHaveBeenCalledTimes(3);
    expect(paidHeading("single")).toBeTruthy();
  });

  it("slows down after a minute, stops after ten, and then offers a button and support, still without a second payment", async () => {
    mocks.confirm.mockResolvedValue(answer());
    await show();
    await tick(FAST_WINDOW_MS);
    const callsAtMinute = mocks.confirm.mock.calls.length;
    await tick(SLOW_POLL_MS);
    expect(mocks.confirm.mock.calls.length).toBe(callsAtMinute + 1);
    await tick(GIVE_UP_MS);
    const settled = mocks.confirm.mock.calls.length;
    await tick(GIVE_UP_MS);
    expect(mocks.confirm.mock.calls.length).toBe(settled);
    expect(screen.getByText(en.Checkout.result.pending.stopped)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.Checkout.result.support })).toBeTruthy();
    expect(screen.queryByRole("link", { name: en.Checkout.result.failed.back })).toBeNull();
    mocks.confirm.mockResolvedValue(answer({ state: "paid" }));
    fireEvent.click(screen.getByRole("button", { name: en.Checkout.result.checkAgain }));
    await act(async () => {});
    expect(paidHeading("single")).toBeTruthy();
  });

  it("keeps saying pending through one dropped call, then carries on", async () => {
    mocks.confirm.mockResolvedValueOnce(answer()).mockResolvedValueOnce({ kind: "unreachable" }).mockResolvedValue(answer({ state: "paid" }));
    await show();
    await tick(FAST_POLL_MS);
    expect(heading(en.Checkout.result.pending.title)).toBeTruthy();
    expect(heading(en.Checkout.result.unreachable.title)).toBeNull();
    await tick(FAST_POLL_MS);
    expect(paidHeading("single")).toBeTruthy();
  });

  it("stops asking when the page is left", async () => {
    mocks.confirm.mockResolvedValue(answer());
    await show();
    cleanup();
    await tick(FAST_POLL_MS * 3);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });
});

describe("could not ask", () => {
  it.each(["ar", "en"] as const)("says it cannot reach the system, that the payment is not lost and not to pay again, and keeps trying, in %s", async (locale) => {
    mocks.confirm.mockResolvedValueOnce({ kind: "unreachable" }).mockResolvedValue(answer({ state: "paid" }));
    await show(ID, locale);
    expect(heading(r(locale).unreachable.title)).toBeTruthy();
    expect(screen.getByText(r(locale).unreachable.body)).toBeTruthy();
    expect(heading(r(locale).failed.title)).toBeNull();
    await tick(FAST_POLL_MS);
    expect(paidHeading("single", locale)).toBeTruthy();
  });
});

describe("failed", () => {
  it.each(["ar", "en"] as const)("shows the bank's reason as it came and leads back to the payment page for the same Plan and Course, in %s", async (locale) => {
    mocks.confirm.mockResolvedValue(answer({ state: "failed", failureReason: "INSUFFICIENT FUNDS" }));
    await show(ID, locale);
    expect(heading(r(locale).failed.title)).toBeTruthy();
    expect(screen.getByText("INSUFFICIENT FUNDS").tagName).toBe("BDI");
    expect(screen.getByRole("link", { name: r(locale).failed.back }).getAttribute("href")).toBe("/checkout?plan=single-course&course=cs101");
  });

  it("puts our own wording on our own reason codes", async () => {
    mocks.confirm.mockResolvedValue(answer({ state: "failed", failureReason: "intent_expired" }));
    await show();
    expect(screen.getByText(new RegExp(en.Checkout.result.failed.reasons.intent_expired))).toBeTruthy();
    expect(screen.queryByText("intent_expired")).toBeNull();
  });

  it("shows an unknown reason as plain text, never as markup", async () => {
    mocks.confirm.mockResolvedValue(answer({ state: "failed", failureReason: "<img src=x onerror=alert(1)>" }));
    await show();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });

  it("goes back to the Plan alone when it had no Course", async () => {
    mocks.confirm.mockResolvedValue(answer({ state: "failed", courseId: null, planId: "all-courses" }));
    await show();
    expect(screen.getByRole("link", { name: en.Checkout.result.failed.back }).getAttribute("href")).toBe("/checkout?plan=all-courses");
  });
});

describe("needs review and refunded", () => {
  it.each(["already_covered", "plan_not_available"] as const)("says the money arrived, why nothing opened (%s) and that the team will contact the student", async (reviewReason) => {
    mocks.confirm.mockResolvedValue(answer({ state: "needs_review", reviewReason }));
    await show();
    expect(heading(en.Checkout.result.review.title)).toBeTruthy();
    expect(screen.getByText(en.Checkout.result.review.reasons[reviewReason])).toBeTruthy();
    expect(screen.getByText(en.Checkout.result.review.body)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.Checkout.result.support })).toBeTruthy();
    expect(screen.queryByRole("link", { name: en.Checkout.result.failed.back })).toBeNull();
  });

  it("links support with the payment reference in the message", async () => {
    mocks.confirm.mockResolvedValue(answer({ state: "needs_review", reviewReason: "already_covered" }));
    await show();
    const href = screen.getByRole("link", { name: en.Checkout.result.support }).getAttribute("href")!;
    expect(new URL(href).searchParams.get("text")).toBe(en.Checkout.result.supportMessage.replace("{reference}", ID));
  });

  it.each(["ar", "en"] as const)("says a refunded payment was given back, opens nothing and offers no way to pay again, in %s", async (locale) => {
    mocks.confirm.mockResolvedValue(answer({ state: "refunded", paidAt: "2026-12-20T10:01:00.000Z", refundedHalalas: 7900, refundedAt: "2026-12-21T09:00:00.000Z" }));
    await show(ID, locale);
    expect(heading(r(locale).refunded.title)).toBeTruthy();
    expect(screen.getByText(r(locale).refunded.body)).toBeTruthy();
    expect(paidHeading("single", locale)).toBeNull();
    expect(screen.queryByRole("link", { name: r(locale).failed.back })).toBeNull();
    expect(screen.queryByRole("link", { name: r(locale).paid.single.action })).toBeNull();
    await tick(60_000);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("keeps the paid state for a partly refunded payment", async () => {
    mocks.confirm.mockResolvedValue(answer({ state: "paid", refundedHalalas: 1000, refundedAt: "2026-12-21T09:00:00.000Z" }));
    await show();
    expect(paidHeading("single")).toBeTruthy();
  });
});

describe("a payment that is not this student's, or not signed in", () => {
  it("says it cannot find the payment, without asking when the id is not an id at all", async () => {
    await show(null);
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(heading(en.Checkout.result.notFound.title)).toBeTruthy();
  });

  it("says it cannot find a payment the backend does not know for this student, and stops asking", async () => {
    mocks.confirm.mockResolvedValue({ kind: "not-found" });
    await show();
    expect(heading(en.Checkout.result.notFound.title)).toBeTruthy();
    await tick(60_000);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("offers sign-in that comes back to this result", async () => {
    mocks.confirm.mockResolvedValue({ kind: "signed-out" });
    await show(ID, "ar");
    const link = screen.getByRole("link", { name: ar.Checkout.result.signedOut.signIn });
    expect(link.getAttribute("href")).toBe(`/sign-in?next=${encodeURIComponent(`/checkout/result?payment=${ID}`)}`);
  });
});

describe("checking", () => {
  it("says it is checking, not to pay again, before the first answer", async () => {
    mocks.confirm.mockReturnValue(new Promise(() => {}));
    await show();
    expect(heading(en.Checkout.result.checking.title)).toBeTruthy();
    expect(screen.getByText(en.Checkout.result.checking.body)).toBeTruthy();
  });
});

describe("the page's h1 and announcements", () => {
  it.each([
    ["checking", null, "checking"],
    ["pending", answer(), "pending"],
    ["failed", answer({ state: "failed", failureReason: "intent_expired" }), "failed"],
    ["needs review", answer({ state: "needs_review", reviewReason: "already_covered" }), "review"],
    ["refunded", answer({ state: "refunded" }), "refunded"],
    ["not found", { kind: "not-found" } as ConfirmOutcome, "notFound"],
    ["signed out", { kind: "signed-out" } as ConfirmOutcome, "signedOut"],
  ] as const)("is the state's own title, once, in %s", async (_name, outcome, key) => {
    mocks.confirm.mockReturnValue(outcome ? Promise.resolve(outcome) : new Promise(() => {}));
    await show();
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe(en.Checkout.result[key].title);
  });

  it("sits in a polite live region, so a new state is announced", async () => {
    mocks.confirm.mockResolvedValue(answer());
    await show();
    expect(screen.getByRole("heading", { level: 1 }).closest("[aria-live='polite']")).toBeTruthy();
  });

  it("gives the checking state a calm sign of life: the face", async () => {
    mocks.confirm.mockReturnValue(new Promise(() => {}));
    await show();
    expect(screen.getByRole("img", { name: en.Brand.name })).toBeTruthy();
  });
});
