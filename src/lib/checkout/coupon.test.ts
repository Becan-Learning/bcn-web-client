import { describe, expect, it } from "vitest";
import { cleanCode, codeFromParam, couponParams, couponRefusal, typedCode } from "./coupon";

describe("a discount code's form", () => {
  it("lowercases and keeps only English letters and digits", () => {
    expect(cleanCode("SARA10")).toBe("sara10");
    expect(cleanCode(" Sa-ra 10! ")).toBe("sara10");
    expect(cleanCode("خصمSARA10")).toBe("sara10");
    /* Look-alikes outside ASCII are dropped before lowercasing: the Kelvin sign would otherwise become a "k". */
    expect(cleanCode("King")).toBe("ing");
  });

  it("cuts what is typed at 32 characters", () => {
    expect(typedCode("A".repeat(40))).toBe("a".repeat(32));
  });

  it("reads a code from a link the same way, and drops what could not be a code", () => {
    expect(codeFromParam("SARA10")).toBe("sara10");
    expect(codeFromParam(["Sara10", "other"])).toBe("sara10");
    expect(codeFromParam("sa")).toBeNull();
    expect(codeFromParam("a".repeat(33))).toBeNull();
    expect(codeFromParam("%%%")).toBeNull();
    expect(codeFromParam(undefined)).toBeNull();
  });
});

describe("what a refusal says about the code", () => {
  it.each([
    [404, "COUPON_NOT_FOUND", "notFound"],
    [409, "COUPON_NOT_STARTED", "notStarted"],
    [409, "COUPON_ENDED", "ended"],
    [409, "COUPON_NOT_FOR_PLAN", "notForPlan"],
    [409, "COUPON_ALREADY_USED", "alreadyUsed"],
    [409, "COUPON_USED_UP", "usedUp"],
    [409, "COUPON_NOT_FOR_ACCOUNT", "notForAccount"],
    [409, "COUPON_NOT_FOR_UPGRADE", "upgrade"],
    [400, "INVALID_REQUEST", "invalid"],
    [429, "RATE_LIMITED", "busy"],
  ])("%s %s is %s", (status, code, reason) => {
    expect(couponRefusal(status, code)).toBe(reason);
  });

  it.each([[409, "ALREADY_COVERED"], [409, "PLAN_NOT_AVAILABLE"], [502, "PAYMENT_GATEWAY_FAILED"], [500, undefined], [0, undefined]])("%s %s is not about the code", (status, code) => {
    expect(couponRefusal(status, code)).toBeNull();
  });
});

describe("the request's parameters", () => {
  it("sends the code alone, which wins over withoutCoupon", () => {
    expect(couponParams({ code: "sara10" })).toEqual([["code", "sara10"]]);
    expect(couponParams({ code: "sara10", withoutCoupon: true })).toEqual([["code", "sara10"]]);
  });

  it("sends withoutCoupon alone, and nothing for the backend's own choice", () => {
    expect(couponParams({ withoutCoupon: true })).toEqual([["withoutCoupon", "true"]]);
    expect(couponParams({})).toEqual([]);
  });
});
