// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ar, authRig, renderForm, resetAuthRig } from "@/components/auth/auth-rig.test-helper";
import type { Institution } from "@/lib/courses/catalog";
import { saveGoogleJoinDraft } from "@/lib/auth/google";
import { JoinForm } from "./join-form";

vi.mock("@/lib/auth/client", async () => (await import("@/components/auth/auth-rig.test-helper")).clientModule());
vi.mock("@/i18n/navigation", async () => (await import("@/components/auth/auth-rig.test-helper")).navigationModule());

/* Sign-up, outcome by outcome, on the real form with a fake `authClient`: the checks before anything is sent, where each server refusal lands (which step, which field), the Google journey and the way out to /verify-email. */

const KEY = "becan:next";
const DESTINATION = "/c/ACC101";
const signUp = authRig.client.signUp.email;
const social = authRig.client.signIn.social;
const form = ar.Join.Form;
const errors = ar.Auth.Errors;
const institutions: Institution[] = [
  { id: "inst1", name: { ar: "جامعة الملك سعود", en: "King Saud University" }, majors: [{ id: "maj1", name: { ar: "المحاسبة", en: "Accounting" } }, { id: "maj2", name: { ar: "التمويل", en: "Finance" } }] },
  { id: "inst2", name: { ar: "جامعة الأميرة نورة", en: "Princess Nourah University" }, majors: [{ id: "maj3", name: { ar: "التسويق", en: "Marketing" } }] },
];

beforeEach(() => {
  sessionStorage.clear();
  resetAuthRig();
});
afterEach(cleanup);

function setup(props: Partial<Parameters<typeof JoinForm>[0]> = {}) {
  const user = userEvent.setup();
  renderForm(<JoinForm next={DESTINATION} institutions={institutions} {...props} />);
  const field = (label: string) => screen.getByLabelText(label);
  const stepOne = async (over: { name?: string; email?: string; password?: string } = {}) => {
    const values = { name: "سارة", email: "sara@example.com", password: "correct-horse", ...over };
    if (values.name) await user.type(field(form.name), values.name);
    if (values.email) await user.type(field(form.email), values.email);
    if (values.password) await user.type(field(form.password), values.password);
  };
  const next = () => user.click(screen.getByRole("button", { name: form.next }));
  const stepTwo = async (over: { phone?: string; institution?: string; major?: string } = {}) => {
    const values = { phone: "0512345678", institution: "inst1", major: "maj1", ...over };
    if (values.phone) await user.type(field(form.phone), values.phone);
    if (values.institution) await user.selectOptions(field(form.university), values.institution);
    if (values.major) await user.selectOptions(field(form.major), values.major);
  };
  const create = () => user.click(screen.getByRole("button", { name: form.submit }));
  /** Everything valid, up to and including the press on «أنشئ حسابك» ("Create your account"). */
  const fillAndCreate = async () => {
    await stepOne();
    await next();
    await stepTwo();
    await create();
  };
  return { user, field, stepOne, next, stepTwo, create, fillAndCreate };
}
const focused = () => document.activeElement?.id;
const onStepTwo = () => screen.getByText(form.stepTwo);

describe("step 1: nothing is sent and nothing advances until it is valid", () => {
  it("asks for the name and focuses it", async () => {
    const { stepOne, next } = setup();
    await stepOne({ name: "" });
    await next();
    expect(screen.getByText(form.nameRequired)).toBeTruthy();
    expect(focused()).toBe("join-name");
    expect(screen.getByText(form.stepOne)).toBeTruthy();
  });

  it("rejects an invalid email and focuses it", async () => {
    const { stepOne, next } = setup();
    await stepOne({ email: "sara@" });
    await next();
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(focused()).toBe("join-email");
  });

  it("rejects a password under 8 characters", async () => {
    const { stepOne, next } = setup();
    await stepOne({ password: "short" });
    await next();
    expect(screen.getByText(errors.passwordTooShort)).toBeTruthy();
    expect(focused()).toBe("join-password");
  });

  it("rejects a password over 128 characters", async () => {
    const { stepOne, next, user } = setup();
    await stepOne({ password: "" });
    await user.click(screen.getByLabelText(form.password));
    await user.paste("x".repeat(129));
    await next();
    expect(screen.getByText(errors.passwordTooLong)).toBeTruthy();
  });

  it("moves to step 2 once step 1 is valid, without calling the server", async () => {
    const { stepOne, next } = setup();
    await stepOne();
    await next();
    expect(onStepTwo()).toBeTruthy();
    await waitFor(() => expect(focused()).toBe("join-phoneNumber"));
    expect(signUp).not.toHaveBeenCalled();
  });
});

describe("step 2: the study details", () => {
  const toStepTwo = async () => {
    const ui = setup();
    await ui.stepOne();
    await ui.next();
    return ui;
  };

  it("rejects an invalid phone number and focuses it", async () => {
    const ui = await toStepTwo();
    await ui.stepTwo({ phone: "12345" });
    await ui.create();
    expect(screen.getByText(errors.invalidPhoneNumber)).toBeTruthy();
    expect(focused()).toBe("join-phoneNumber");
    expect(signUp).not.toHaveBeenCalled();
  });

  it("asks for a university", async () => {
    const ui = await toStepTwo();
    await ui.stepTwo({ institution: "", major: "" });
    await ui.create();
    expect(screen.getByText(errors.invalidInstitution)).toBeTruthy();
    expect(focused()).toBe("join-institutionId");
  });

  it("asks for a major", async () => {
    const ui = await toStepTwo();
    await ui.stepTwo({ major: "" });
    await ui.create();
    expect(screen.getByText(errors.invalidMajor)).toBeTruthy();
    expect(focused()).toBe("join-majorId");
  });

  it("offers only the majors of the chosen university, and forgets the major when the university changes", async () => {
    const ui = await toStepTwo();
    await ui.stepTwo();
    expect((ui.field(form.major) as HTMLSelectElement).options).toHaveLength(3);
    await ui.user.selectOptions(ui.field(form.university), "inst2");
    expect((ui.field(form.major) as HTMLSelectElement).value).toBe("");
    expect((ui.field(form.major) as HTMLSelectElement).options).toHaveLength(2);
  });

  it("goes back to step 1 with the values kept", async () => {
    const ui = await toStepTwo();
    await ui.user.click(screen.getByRole("button", { name: form.back }));
    expect(screen.getByText(form.stepOne)).toBeTruthy();
    expect((ui.field(form.name) as HTMLInputElement).value).toBe("سارة");
  });
});

describe("a valid sign-up", () => {
  /* A type="email" field drops surrounding spaces by itself, so the email's `.trim()` cannot be observed from the screen; the name's can. */
  it("sends the cleaned values and a verification link that carries the destination", async () => {
    const ui = setup();
    await ui.stepOne({ name: "  سارة ", email: " sara@example.com " });
    await ui.next();
    await ui.stepTwo({ phone: "0512 345 678" });
    await ui.create();
    expect(signUp).toHaveBeenCalledWith({
      name: "سارة",
      email: "sara@example.com",
      password: "correct-horse",
      phoneNumber: "+966512345678",
      institutionId: "inst1",
      majorId: "maj1",
      callbackURL: `/verify-email?${new URLSearchParams({ next: DESTINATION })}`,
    });
  });

  it("goes to /verify-email with the email and the destination, and clears the stored copy", async () => {
    const ui = setup();
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
    await ui.fillAndCreate();
    expect(authRig.router.push).toHaveBeenCalledWith(
      `/verify-email?${new URLSearchParams({ email: "sara@example.com", next: DESTINATION })}`,
    );
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("does not send twice while the first is in flight", async () => {
    let finish!: (value: { error: null }) => void;
    signUp.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const ui = setup();
    await ui.fillAndCreate();
    expect((screen.getByRole("button", { name: form.submitting }) as HTMLButtonElement).disabled).toBe(true);
    /* The disabled fieldset keeps the keyboard out, so the guard in the handler is reached through the form's own event. */
    fireEvent.submit(screen.getByRole("button", { name: form.submitting }).closest("form")!);
    expect(signUp).toHaveBeenCalledTimes(1);
    finish({ error: null });
    await waitFor(() => expect(authRig.router.push).toHaveBeenCalledTimes(1));
  });
});

describe("where each server refusal lands", () => {
  const refuse = async (error: { code?: string; status?: number }) => {
    signUp.mockResolvedValueOnce({ data: null, error });
    const ui = setup();
    await ui.fillAndCreate();
    return ui;
  };
  const onStepOne = () => expect(screen.getByText(form.stepOne)).toBeTruthy();

  it("USER_ALREADY_EXISTS: step 1, the email field", async () => {
    await refuse({ code: "USER_ALREADY_EXISTS" });
    onStepOne();
    expect(screen.getByText(errors.emailTaken)).toBeTruthy();
    expect(focused()).toBe("join-email");
  });

  it("INVALID_EMAIL: step 1, the email field", async () => {
    await refuse({ code: "INVALID_EMAIL" });
    onStepOne();
    expect(screen.getByText(errors.invalidEmail)).toBeTruthy();
    expect(focused()).toBe("join-email");
  });

  it("PASSWORD_TOO_SHORT: step 1, the password field", async () => {
    await refuse({ code: "PASSWORD_TOO_SHORT" });
    onStepOne();
    expect(screen.getByText(errors.passwordTooShort)).toBeTruthy();
    expect(focused()).toBe("join-password");
  });

  it("PHONE_NUMBER_TAKEN: step 2, the phone field", async () => {
    await refuse({ code: "PHONE_NUMBER_TAKEN" });
    expect(onStepTwo()).toBeTruthy();
    expect(screen.getByText(errors.phoneNumberTaken)).toBeTruthy();
    expect(focused()).toBe("join-phoneNumber");
  });

  it("INVALID_INSTITUTION: step 2, the university field", async () => {
    await refuse({ code: "INVALID_INSTITUTION" });
    expect(screen.getByText(errors.invalidInstitution)).toBeTruthy();
    expect(focused()).toBe("join-institutionId");
  });

  it("INVALID_MAJOR: step 2, the major field", async () => {
    await refuse({ code: "INVALID_MAJOR" });
    expect(screen.getByText(errors.invalidMajor)).toBeTruthy();
    expect(focused()).toBe("join-majorId");
  });

  it("BANNED_USER: the form message with the support link", async () => {
    await refuse({ code: "BANNED_USER" });
    expect(screen.getByText(errors.accountBanned)).toBeTruthy();
    expect(screen.getByRole("link", { name: ar.Auth.Banned.contact })).toBeTruthy();
    expect(focused()).toBe("join-form");
  });

  it("an unknown code: the generic message on the form", async () => {
    await refuse({ code: "SOMETHING_NEW" });
    expect(screen.getByText(errors.generic)).toBeTruthy();
    expect(focused()).toBe("join-form");
  });

  it("a refusal keeps the stored destination and does not navigate", async () => {
    await refuse({ code: "USER_ALREADY_EXISTS" });
    expect(sessionStorage.getItem(KEY)).toBe(DESTINATION);
    expect(authRig.router.push).not.toHaveBeenCalled();
  });

  it("a thrown request: the generic message, and the form works again", async () => {
    signUp.mockRejectedValueOnce(new Error("network"));
    const ui = setup();
    await ui.fillAndCreate();
    expect(screen.getByText(errors.generic)).toBeTruthy();
    expect(authRig.router.push).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: form.submit }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Google", () => {
  const phone = "0512345678";

  it("«متابعة بحساب Google» (Continue with Google) jumps to the study details only", async () => {
    const ui = setup();
    await ui.user.click(screen.getByRole("button", { name: form.google }));
    expect(screen.getByText(form.stepGoogle)).toBeTruthy();
    expect(screen.getByRole("button", { name: form.submitGoogle })).toBeTruthy();
    await ui.user.click(screen.getByRole("button", { name: form.useEmail }));
    expect(screen.getByText(form.stepOne)).toBeTruthy();
  });

  it("checks the study details before leaving", async () => {
    const ui = setup();
    await ui.user.click(screen.getByRole("button", { name: form.google }));
    await ui.user.click(screen.getByRole("button", { name: form.submitGoogle }));
    expect(screen.getByText(errors.invalidPhoneNumber)).toBeTruthy();
    expect(social).not.toHaveBeenCalled();
  });

  it("sends the sign-up request, keeps a draft of the details and clears the stored destination", async () => {
    const ui = setup();
    await ui.user.click(screen.getByRole("button", { name: form.google }));
    await ui.stepTwo({ phone });
    await ui.user.click(screen.getByRole("button", { name: form.submitGoogle }));
    expect(social).toHaveBeenCalledWith(expect.objectContaining({
      provider: "google",
      requestSignUp: true,
      additionalData: { phoneNumber: "+966512345678", institutionId: "inst1", majorId: "maj1" },
      callbackURL: DESTINATION,
      errorCallbackURL: `/join?${new URLSearchParams({ method: "google", next: DESTINATION })}`,
    }));
    expect(sessionStorage.getItem("becan:join-google")).toContain("inst1");
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("a refusal before the redirect lands on the study field it names", async () => {
    social.mockResolvedValueOnce({ data: null, error: { code: "PHONE_NUMBER_TAKEN" } });
    const ui = setup();
    await ui.user.click(screen.getByRole("button", { name: form.google }));
    await ui.stepTwo({ phone });
    await ui.user.click(screen.getByRole("button", { name: form.submitGoogle }));
    expect(await screen.findByText(errors.phoneNumberTaken)).toBeTruthy();
    expect(focused()).toBe("join-phoneNumber");
  });

  it("an email error in Google mode becomes a form error, since there is no email field", async () => {
    social.mockResolvedValueOnce({ data: null, error: { code: "USER_ALREADY_EXISTS" } });
    const ui = setup();
    await ui.user.click(screen.getByRole("button", { name: form.google }));
    await ui.stepTwo({ phone });
    await ui.user.click(screen.getByRole("button", { name: form.submitGoogle }));
    expect(await screen.findByText(errors.emailTaken)).toBeTruthy();
    expect(focused()).toBe("join-form");
  });

  it("coming back from Google with an error shows it and restores the saved study details", async () => {
    saveGoogleJoinDraft({ phoneNumber: phone, institutionId: "inst1", majorId: "maj2" });
    const ui = setup({ initialGoogle: true, oauthError: "access_denied" });
    expect(screen.getByText(errors.googleCancelled)).toBeTruthy();
    await waitFor(() => expect((ui.field(form.phone) as HTMLInputElement).value).toBe(phone));
    expect((ui.field(form.university) as HTMLSelectElement).value).toBe("inst1");
    expect((ui.field(form.major) as HTMLSelectElement).value).toBe("maj2");
    expect(sessionStorage.getItem("becan:join-google")).toBeNull();
  });

  it("a sign-in with no account explains why the student is here", () => {
    setup({ initialGoogle: true, noAccountNotice: true });
    expect(screen.getByText(form.noAccountTitle)).toBeTruthy();
  });
});

describe("when the university list could not load", () => {
  it("says so, disables the submit and retries by refreshing the page", async () => {
    const ui = setup({ institutions: [] });
    await ui.stepOne();
    await ui.next();
    expect(screen.getByText(form.catalogUnavailable)).toBeTruthy();
    expect((screen.getByRole("button", { name: form.submit }) as HTMLButtonElement).disabled).toBe(true);
    await ui.user.click(screen.getByRole("button", { name: form.retry }));
    expect(authRig.router.refresh).toHaveBeenCalled();
  });
});

it("a visitor who is already signed in is sent on without the form", async () => {
  authRig.account.value = { emailVerified: true };
  setup();
  await waitFor(() => expect(authRig.router.replace).toHaveBeenCalledWith(DESTINATION));
});
