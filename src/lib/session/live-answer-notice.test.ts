import { describe, expect, it } from "vitest";
import { liveAnswerNotice } from "./live-answer-notice";

const free = { countShown: true, warnAt: 3 };
const paid = { countShown: false, warnAt: 10 };
const base = { capped: false, warningDismissed: false };

describe("the Live answer notice under the question box", () => {
  it("shows a Free student the count while any are left, and never warns them", () => {
    expect(liveAnswerNotice({ ...free, ...base, left: 10 })).toEqual({ kind: "count", left: 10 });
    expect(liveAnswerNotice({ ...free, ...base, left: 3 })).toEqual({ kind: "count", left: 3 });
    expect(liveAnswerNotice({ ...free, ...base, left: 1 })).toEqual({ kind: "count", left: 1 });
  });

  it("says the Period is used at the cap for Free, by the count or by the block", () => {
    expect(liveAnswerNotice({ ...free, ...base, left: 0 })).toEqual({ kind: "cap", plan: "free" });
    expect(liveAnswerNotice({ ...free, ...base, left: 4, capped: true })).toEqual({ kind: "cap", plan: "free" });
    expect(liveAnswerNotice({ ...free, ...base, left: null, capped: true })).toEqual({ kind: "cap", plan: "free" });
  });

  it("shows a paid student no number and no warning until the count left reaches the threshold", () => {
    expect(liveAnswerNotice({ ...paid, ...base, left: 100 })).toEqual({ kind: "none" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 11 })).toEqual({ kind: "none" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 10 })).toEqual({ kind: "warning" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 4 })).toEqual({ kind: "warning" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 1 })).toEqual({ kind: "warning" });
  });

  it("does not bring a dismissed warning back, and the cap replaces it", () => {
    expect(liveAnswerNotice({ ...paid, ...base, left: 5, warningDismissed: true })).toEqual({ kind: "none" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 0, warningDismissed: true })).toEqual({ kind: "cap", plan: "paid" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 0 })).toEqual({ kind: "cap", plan: "paid" });
    expect(liveAnswerNotice({ ...paid, ...base, left: 6, capped: true })).toEqual({ kind: "cap", plan: "paid" });
  });

  it("says nothing with no cap, and for a threshold of zero never warns", () => {
    expect(liveAnswerNotice({ ...free, ...base, left: null })).toEqual({ kind: "none" });
    expect(liveAnswerNotice({ ...paid, ...base, left: null })).toEqual({ kind: "none" });
    expect(liveAnswerNotice({ countShown: false, warnAt: 0, ...base, left: 5 })).toEqual({ kind: "none" });
  });
});
