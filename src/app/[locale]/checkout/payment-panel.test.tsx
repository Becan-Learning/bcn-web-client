// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import { BANK_DETAILS } from "@/lib/data/support";
import { PaymentPanel, type CourseOption } from "./payment-panel";

/* `kit` pulls in the navigation module, which needs the Next runtime; the panel itself navigates nowhere. */
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));

/* The payment page's interactive part: the Course choice, the steps, the four bank rows with their copy buttons and the WhatsApp link. */

const courses: CourseOption[] = [
  { id: "cs101", name: "Intro to CS", code: "CS101", institution: "King Saud University" },
  { id: "math101", name: "Calculus", code: "MATH 101", institution: "King Saud University" },
];
const EMAIL = "sara@example.com";

function setup(over: Partial<Parameters<typeof PaymentPanel>[0]> = {}, locale: "ar" | "en" = "en") {
  const user = userEvent.setup();
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <PaymentPanel planName="Single course" amount="SAR 79" needsCourse courses={courses} initialCourseId="cs101" email={EMAIL} {...over} />
    </NextIntlClientProvider>,
  );
  return user;
}
const messages = (locale: "ar" | "en") => (locale === "ar" ? ar : en).Checkout;
const whatsappLink = () => screen.queryByRole("link", { name: /WhatsApp|واتساب/ }) as HTMLAnchorElement | null;
const messageOf = (link: HTMLAnchorElement) => new URL(link.href).searchParams.get("text")!;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("with the Course chosen", () => {
  it("shows the three steps in order, with the amount and no promise of how long activation takes", () => {
    setup();
    const steps = within(screen.getByRole("list", { name: en.Checkout.stepsTitle })).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual(["1Transfer SAR 79 to the bank account below.", "2Send the transfer receipt to customer service on WhatsApp.", "3We activate your plan."]);
  });

  it("shows four bank rows, each with its own copy button, and the IBAN grouped in fours", () => {
    setup();
    expect(screen.getAllByRole("button", { name: /^Copy / })).toHaveLength(4);
    expect(screen.getByText("SA53 1000 0059 2000 0021 7603").getAttribute("dir")).toBe("ltr");
    expect(screen.getByText(BANK_DETAILS.accountNumber).getAttribute("dir")).toBe("ltr");
    for (const label of [en.Checkout.bankName, en.Checkout.accountHolder, en.Checkout.iban, en.Checkout.accountNumber]) expect(screen.getByText(label)).toBeTruthy();
  });

  it.each([["bankName", BANK_DETAILS.bankName.en], ["accountHolder", BANK_DETAILS.accountHolder.en], ["iban", BANK_DETAILS.iban], ["accountNumber", BANK_DETAILS.accountNumber]] as const)(
    "copies the exact %s value and confirms on its own row",
    async (key, expected) => {
      const user = setup();
      await user.click(screen.getByRole("button", { name: `Copy ${en.Checkout[key]}` }));
      expect(await navigator.clipboard.readText()).toBe(expected);
      const confirmations = screen.getAllByRole("status").filter((region) => region.textContent === en.Checkout.copied);
      expect(confirmations).toHaveLength(1);
      expect(confirmations[0].closest("li")?.textContent).toContain(en.Checkout[key]);
    },
  );

  it("copies the IBAN without spaces although it is shown grouped", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: `Copy ${en.Checkout.iban}` }));
    expect(await navigator.clipboard.readText()).toBe(BANK_DETAILS.iban);
    expect(await navigator.clipboard.readText()).not.toContain(" ");
  });

  it("keeps the confirmation in a live region that exists before the copy, then clears it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <PaymentPanel planName="Single course" amount="SAR 79" needsCourse courses={courses} initialCourseId="cs101" email={EMAIL} />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole("status")).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: `Copy ${en.Checkout.iban}` }));
    expect((await screen.findByText(en.Checkout.copied)).getAttribute("role")).toBe("status");
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getAllByRole("status").every((region) => region.textContent === "")).toBe(true);
  });

  it("says so, and does not confirm, when the browser refuses the copy", async () => {
    const user = setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    await user.click(screen.getByRole("button", { name: `Copy ${en.Checkout.iban}` }));
    expect(screen.queryByText(en.Checkout.copied)).toBeNull();
    expect(screen.getByText(en.Checkout.copyFailed)).toBeTruthy();
  });

  it.each(["en", "ar"] as const)("builds a WhatsApp link whose message names the Plan, the Course and the Account's email in %s", (locale) => {
    setup({}, locale);
    const link = whatsappLink()!;
    expect(link.href.startsWith("https://wa.me/966501473370?text=")).toBe(true);
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    const message = messageOf(link);
    expect(message).toContain("Single course");
    expect(message).toContain("Intro to CS (CS101)");
    expect(message).toContain(EMAIL);
    expect(message).toContain(locale === "ar" ? "السلام عليكم" : "Hi,");
  });

  it("follows the Course the student picks", async () => {
    const user = setup();
    await user.selectOptions(screen.getByRole("combobox"), "math101");
    expect(messageOf(whatsappLink()!)).toContain("Calculus (MATH 101)");
    expect(messageOf(whatsappLink()!)).not.toContain("Intro to CS");
  });

  it("is the page's one amber button", () => {
    setup();
    expect(document.querySelectorAll(".bg-pressable")).toHaveLength(1);
  });
});

describe("with no Course chosen", () => {
  it("shows neither the bank details nor the WhatsApp button until a Course is picked", async () => {
    const user = setup({ initialCourseId: null });
    expect(screen.queryByText(en.Checkout.bankTitle)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Copy / })).toBeNull();
    expect(whatsappLink()).toBeNull();
    expect(screen.getByText(en.Checkout.chooseCourseFirst)).toBeTruthy();
    expect(screen.getByRole("list", { name: en.Checkout.stepsTitle })).toBeTruthy();
    await user.selectOptions(screen.getByRole("combobox"), "cs101");
    expect(screen.getAllByRole("button", { name: /^Copy / })).toHaveLength(4);
    expect(whatsappLink()).not.toBeNull();
  });

  it("hides them again when the student clears the choice", async () => {
    const user = setup();
    await user.selectOptions(screen.getByRole("combobox"), "");
    expect(whatsappLink()).toBeNull();
    expect(screen.queryByText(en.Checkout.bankTitle)).toBeNull();
  });

  it("labels the Course choice and marks it required", () => {
    setup({ initialCourseId: null }, "ar");
    const select = screen.getByLabelText(new RegExp(messages("ar").courseLabel)) as HTMLSelectElement;
    expect(select.required).toBe(true);
    expect(select.value).toBe("");
  });

  it("says there are no published Courses, and shows nothing to pay with, when the list is empty", () => {
    setup({ courses: [], initialCourseId: null });
    expect(screen.getByText(en.Checkout.noCourses)).toBeTruthy();
    expect(whatsappLink()).toBeNull();
    expect(screen.queryByText(en.Checkout.bankTitle)).toBeNull();
  });
});

describe("All courses", () => {
  it("shows the bank details and the button at once, with no Course in the message", () => {
    setup({ planName: "All courses", needsCourse: false, courses: [], initialCourseId: null });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Copy / })).toHaveLength(4);
    const message = messageOf(whatsappLink()!);
    expect(message).toContain("All courses");
    expect(message).toContain(EMAIL);
    expect(message).not.toContain("Course:");
  });
});
