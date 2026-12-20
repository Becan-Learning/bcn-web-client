import { describe, expect, it, vi } from "vitest";
import { confirmPayment, startPayment } from "./client";

const ID = "6f1c2b0e-3a4d-4c55-9a8e-0b1c2d3e4f50";
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
const refusal = (status: number, code: string) => reply(status, { error: { message: "x", code } });
const started = { paymentId: ID, intentId: "i-1", clientSecret: "s-1", totalHalalas: 7900, currency: "SAR" };
const payment = { id: ID, state: "pending", kind: "purchase", planId: "lite", courseId: null, fromPlanId: null, fromCourseId: null, totalHalalas: 7900, refundedHalalas: 0, currency: "SAR", failureReason: null, reviewReason: null, createdAt: "2026-12-20T10:00:00.000Z", paidAt: null, refundedAt: null };
const input = { plan: "lite", course: "cs101", language: "ar" as const };

describe("startPayment", () => {
  it("posts the Plan, the Course and the language, and never an amount", async () => {
    const fetchImpl = reply(201, started);
    expect(await startPayment(input, fetchImpl)).toEqual({ kind: "started", payment: started });
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0];
    expect(url).toBe("/api/v1/me/payments");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual(input);
  });

  it("sends the code, or withoutCoupon, with the same names the quote takes, and nothing else about a Coupon", async () => {
    const withCode = reply(201, started);
    await startPayment({ ...input, code: "sara10" }, withCode);
    expect(JSON.parse(vi.mocked(withCode).mock.calls[0][1]?.body as string)).toEqual({ ...input, code: "sara10" });
    const without = reply(201, started);
    await startPayment({ ...input, withoutCoupon: true }, without);
    expect(JSON.parse(vi.mocked(without).mock.calls[0][1]?.body as string)).toEqual({ ...input, withoutCoupon: true });
  });

  it.each([["not found", 404, "COUPON_NOT_FOUND"], ["used up", 409, "COUPON_USED_UP"], ["not for the Account", 409, "COUPON_NOT_FOR_ACCOUNT"], ["ended", 409, "COUPON_ENDED"]])("maps a code that no longer holds (%s) to coupon", async (_name, status, code) => {
    expect(await startPayment({ ...input, code: "sara10" }, refusal(status, code))).toEqual({ kind: "refused", reason: "coupon" });
  });

  it.each([
    ["covered (already on a paid Plan)", 409, "ALREADY_COVERED", "covered"],
    ["covered (nothing to buy)", 409, "NOTHING_TO_BUY", "covered"],
    ["unavailable (not on sale)", 409, "PLAN_NOT_AVAILABLE", "unavailable"],
    ["unavailable (no such Plan)", 404, "PLAN_NOT_FOUND", "unavailable"],
    ["the gateway", 502, "PAYMENT_GATEWAY_FAILED", "gateway"],
    ["busy (rate limit)", 429, "RATE_LIMITED", "busy"],
    ["signed out", 401, "UNAUTHORIZED", "signed-out"],
    ["anything else", 500, "BOOM", "failed"],
  ])("maps %s", async (_name, status, code, reason) => {
    expect(await startPayment(input, refusal(status, code))).toEqual({ kind: "refused", reason });
  });

  it("maps a dropped connection to network", async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    expect(await startPayment(input, fetchImpl)).toEqual({ kind: "refused", reason: "network" });
  });
});

describe("confirmPayment", () => {
  it("posts to the Payment's own confirm route and returns the Payment", async () => {
    const fetchImpl = reply(200, payment);
    expect(await confirmPayment(ID, fetchImpl)).toEqual({ kind: "payment", payment });
    expect(vi.mocked(fetchImpl).mock.calls[0][0]).toBe(`/api/v1/me/payments/${ID}/confirm`);
    expect(vi.mocked(fetchImpl).mock.calls[0][1]?.method).toBe("POST");
  });

  it.each([
    ["not found", 404, "PAYMENT_NOT_FOUND", "not-found"],
    ["signed out", 401, "UNAUTHORIZED", "signed-out"],
    ["the gateway down", 502, "PAYMENT_GATEWAY_FAILED", "unreachable"],
    ["a rate limit", 429, "RATE_LIMITED", "unreachable"],
  ])("maps %s", async (_name, status, code, kind) => {
    expect(await confirmPayment(ID, refusal(status, code))).toEqual({ kind });
  });

  it("never reads a dropped connection or a malformed answer as a verdict", async () => {
    const down = vi.fn(async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    expect(await confirmPayment(ID, down)).toEqual({ kind: "unreachable" });
    expect(await confirmPayment(ID, reply(200, { state: "paid" }))).toEqual({ kind: "unreachable" });
  });
});
