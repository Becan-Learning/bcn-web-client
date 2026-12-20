// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { COUPON_REASONS } from "@/lib/checkout/coupon";
import { CouponPanel, CouponRemove, type CouponPanelProps } from "./coupon-panel";

const replace = vi.fn();
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ replace }), Link: () => null }));

const wrap = (node: React.ReactNode, locale: "ar" | "en") => (
  <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">{node}</NextIntlClientProvider>
);
const setup = (props: Partial<CouponPanelProps> = {}, locale: "ar" | "en" = "en") =>
  render(wrap(<CouponPanel planId="lite" courseId="cs101" applied={false} typed="" reason={null} {...props} />, locale));
/** The field is behind the quiet "Have a discount code?" button until the student opens it. */
const open = async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: en.Checkout.coupon.toggle }));
afterEach(() => { cleanup(); replace.mockReset(); });

describe("the code field", () => {
  it("is a quiet text button until it is opened, and opens in place with the focus in the field", async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.queryByRole("textbox")).toBeNull();
    await open(user);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: new RegExp(en.Checkout.coupon.fieldLabel) }));
    expect(screen.queryByRole("button", { name: en.Checkout.coupon.toggle })).toBeNull();
  });

  it("lowercases what is typed and keeps only English letters and digits", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    const field = screen.getByRole("textbox") as HTMLInputElement;
    await user.type(field, "SARA-10 ص!");
    expect(field.value).toBe("sara10");
  });

  it("keeps the Apply button off until the code could be one (3 characters)", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    const apply = screen.getByRole("button", { name: en.Checkout.coupon.apply }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    await user.type(screen.getByRole("textbox"), "sa");
    expect(apply.disabled).toBe(true);
    await user.type(screen.getByRole("textbox"), "r");
    expect(apply.disabled).toBe(false);
  });

  it("moves to the same Plan and Course with the code, so the quote is read with it", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.type(screen.getByRole("textbox"), "Sara10{Enter}");
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101&code=sara10", { scroll: false });
  });

  it("sends nothing for a code that is too short", async () => {
    const user = userEvent.setup();
    setup();
    await open(user);
    await user.type(screen.getByRole("textbox"), "ab{Enter}");
    expect(replace).not.toHaveBeenCalled();
  });

  it("starts open, with the code the page was opened with, when that code was refused", () => {
    setup({ typed: "sara10", reason: "ended" });
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("sara10");
    expect(screen.queryByRole("button", { name: en.Checkout.coupon.toggle })).toBeNull();
  });

  it("stays a quiet button when the page was opened without a refused code", () => {
    setup({ typed: "", reason: null });
    expect(screen.getByRole("button", { name: en.Checkout.coupon.toggle })).toBeTruthy();
  });
});

describe("a refused code", () => {
  it.each(["ar", "en"] as const)("says why in %s, with the code left to edit", (locale) => {
    setup({ typed: "sara10", reason: "ended" }, locale);
    const messages = (locale === "ar" ? ar : en).Checkout.coupon;
    expect(screen.getByRole("alert").textContent).toBe(messages.reasons.ended);
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
  });

  it("stops saying it once the student edits the code", async () => {
    const user = userEvent.setup();
    setup({ typed: "sara10", reason: "ended" });
    await user.type(screen.getByRole("textbox"), "1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has words in both languages for every reason, none of which says whose code it is", () => {
    for (const reason of COUPON_REASONS) {
      expect(ar.Checkout.coupon.reasons[reason], reason).toBeTruthy();
      expect(en.Checkout.coupon.reasons[reason], reason).toBeTruthy();
    }
    expect(ar.Checkout.coupon.reasons.notForAccount).toBe("كود الخصم هذا مو لحسابك. تقدر تدفع بدونه أو تجرّب كود ثاني.");
    expect(en.Checkout.coupon.reasons.notForAccount).not.toMatch(/email|someone|belongs/i);
  });
});

describe("an applied Coupon", () => {
  it("shows no field at all: the summary's rows carry the numbers", () => {
    setup({ applied: true, typed: "sara10" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("still says why a typed code was refused beside the applied one (a bad link code while the Account's own Coupon applies)", () => {
    setup({ applied: true, typed: "bad", reason: "notFound" });
    expect(screen.getByRole("alert").textContent).toBe(en.Checkout.coupon.reasons.notFound);
  });
});

describe("Remove", () => {
  it("asks for no Coupon at all, so the Account's own does not come back", async () => {
    const user = userEvent.setup();
    render(wrap(<CouponRemove planId="lite" courseId="cs101" code="sara10" />, "en"));
    await user.click(screen.getByRole("button", { name: en.Checkout.coupon.removeLabel.replace("{code}", "sara10") }));
    expect(replace).toHaveBeenCalledWith("/checkout?plan=lite&course=cs101&withoutCoupon=true", { scroll: false });
  });

  it("keeps the Plan alone when there is no Course", async () => {
    const user = userEvent.setup();
    render(wrap(<CouponRemove planId="all-courses" courseId={null} code="sara10" />, "ar"));
    await user.click(screen.getByRole("button"));
    expect(replace).toHaveBeenCalledWith("/checkout?plan=all-courses&withoutCoupon=true", { scroll: false });
  });
});
